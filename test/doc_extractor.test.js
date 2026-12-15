import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { openDatabase } from '../src/db.js';
import { extractDocumentToMarkdown } from '../src/doc_extractor.js';
import { indexKnowledgeDirs } from '../src/knowledge.js';
import { getMediaL1, registerMedia, searchMedia } from '../src/media.js';

/** Minimal valid ZIP writer (method 8 deflate) for real OOXML fixtures in tests. */
function buildZip(files) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const comp = zlib.deflateRawSync(raw);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(8, 8); // deflate
    lh.writeUInt32LE(0, 14); // crc optional for our reader
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, comp);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(0, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(offset, 42);
    cdParts.push(cd, nameBuf);

    offset += lh.length + nameBuf.length + comp.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function buildFlatePdf(contentStreamText, { scanned = false } = {}) {
  const compressed = zlib.deflateSync(Buffer.from(contentStreamText, 'latin1'));
  const header = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'
    + '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'
    + '3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n';
  const obj4Head = scanned
    ? `4 0 obj\n<< /Subtype /Image /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`
    : `4 0 obj\n<< /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`;
  const obj4Tail = '\nendstream\nendobj\n%%EOF\n';
  return Buffer.concat([Buffer.from(header + obj4Head, 'latin1'), compressed, Buffer.from(obj4Tail, 'latin1')]);
}

test('Pure-Node CPU document extractor handles DOCX, XLSX, PPTX, born-digital PDF, scanned PDF -> needsVision, HTML, and CSV', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-docex-'));
  try {
    // 1. DOCX with Heading + paragraph + pipe table
    const docxPath = path.join(tmpDir, 'architecture_spec.docx');
    fs.writeFileSync(docxPath, buildZip({
      'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:body>
            <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>CrossMem CPU Extractor Spec</w:t></w:r></w:p>
            <w:p><w:r><w:t>Локальный разбор документов без Python и GPU.</w:t></w:r></w:p>
            <w:tbl>
              <w:tr><w:tc><w:p><w:r><w:t>Format</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Engine</w:t></w:r></w:p></w:tc></w:tr>
              <w:tr><w:tc><w:p><w:r><w:t>DOCX</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>PureNodeZlib</w:t></w:r></w:p></w:tc></w:tr>
            </w:tbl>
          </w:body>
        </w:document>`,
    }));
    const docx = extractDocumentToMarkdown(docxPath);
    assert.equal(docx.ok, true);
    assert.equal(docx.format, 'docx');
    assert.equal(docx.needsVision, false);
    assert.match(docx.markdown, /# CrossMem CPU Extractor Spec/);
    assert.match(docx.markdown, /Локальный разбор документов/);
    assert.match(docx.markdown, /\| Format \| Engine \|/);
    assert.match(docx.markdown, /\| DOCX \| PureNodeZlib \|/);

    // 2. XLSX with sharedStrings + workbook sheet names + numeric values
    const xlsxPath = path.join(tmpDir, 'budget_q4.xlsx');
    fs.writeFileSync(xlsxPath, buildZip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="LatencyMetrics" sheetId="1"/></sheets></workbook>',
      'xl/sharedStrings.xml': '<sst><si><t>Component</t></si><si><t>Ms</t></si><si><t>VectorLookup</t></si></sst>',
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
        <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>38</v></c></row>
      </sheetData></worksheet>`,
    }));
    const xlsx = extractDocumentToMarkdown(xlsxPath);
    assert.equal(xlsx.ok, true);
    assert.equal(xlsx.format, 'xlsx');
    assert.equal(xlsx.sheetCount, 1);
    assert.match(xlsx.markdown, /## LatencyMetrics/);
    assert.match(xlsx.markdown, /\| VectorLookup \| 38 \|/);

    // 3. PPTX with slide + speaker notes
    const pptxPath = path.join(tmpDir, 'pitch_deck.pptx');
    fs.writeFileSync(pptxPath, buildZip({
      'ppt/slides/slide1.xml': '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Shared Local Brain</a:t></a:r></a:p><a:p><a:r><a:t>Zero cloud dependency across 5 IDEs</a:t></a:r></a:p></p:sld>',
      'ppt/notesSlides/notesSlide1.xml': '<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Highlight sub-50ms search speed</a:t></a:r></a:p></p:notes>',
    }));
    const pptx = extractDocumentToMarkdown(pptxPath);
    assert.equal(pptx.ok, true);
    assert.equal(pptx.format, 'pptx');
    assert.equal(pptx.slideCount, 1);
    assert.match(pptx.markdown, /Slide 1: Shared Local Brain/);
    assert.match(pptx.markdown, /Zero cloud dependency across 5 IDEs/);
    assert.match(pptx.markdown, /Highlight sub-50ms search speed/);

    // 4. Born-digital FlateDecode PDF
    const pdfPath = path.join(tmpDir, 'rfc_protocol.pdf');
    fs.writeFileSync(pdfPath, buildFlatePdf(
      'BT /F1 12 Tf 72 720 Td (CrossMem Protocol Specification Version 5.1) Tj T* (All memory indexing runs locally inside SQLite FTS5 with zero cloud upload.) Tj ET'
    ));
    const pdf = extractDocumentToMarkdown(pdfPath);
    assert.equal(pdf.ok, true);
    assert.equal(pdf.format, 'pdf');
    assert.equal(pdf.needsVision, false);
    assert.match(pdf.markdown, /CrossMem Protocol Specification Version 5\.1/);
    assert.match(pdf.markdown, /SQLite FTS5 with zero cloud upload/);

    // 5. Scanned PDF (< 40 chars/page) -> auto-escalate to Vision!
    const scanPdfPath = path.join(tmpDir, 'scanned_receipt.pdf');
    fs.writeFileSync(scanPdfPath, buildFlatePdf('binary-jpeg-data', { scanned: true }));
    const scanPdf = extractDocumentToMarkdown(scanPdfPath);
    assert.equal(scanPdf.ok, true);
    assert.equal(scanPdf.needsVision, true);
    assert.equal(scanPdf.markdown, '');

    // 6. HTML + CSV
    const htmlPath = path.join(tmpDir, 'guide.html');
    fs.writeFileSync(htmlPath, '<html><head><style>body{color:red}</style></head><body><h1>Setup Guide</h1><p>Run installer once.</p></body></html>');
    const html = extractDocumentToMarkdown(htmlPath);
    assert.equal(html.ok, true);
    assert.match(html.markdown, /# Setup Guide/);
    assert.doesNotMatch(html.markdown, /color:red/);

    const csvPath = path.join(tmpDir, 'metrics.csv');
    fs.writeFileSync(csvPath, 'Metric,Value\nRecall,"40/40"\nLatency,38ms\n');
    const csv = extractDocumentToMarkdown(csvPath);
    assert.equal(csv.ok, true);
    assert.match(csv.markdown, /\| Recall \| 40\/40 \|/);

    // 7. End-to-end integration with media_index + media_fts AND knowledge directory indexer!
    const db = openDatabase(path.join(tmpDir, 'memory.db'));
    try {
      const regDocx = registerMedia(db, { filePath: docxPath, projectKey: 'proj-docs' });
      assert.equal(regDocx.ok, true);
      assert.equal(regDocx.status, 'indexed_text');
      assert.equal(regDocx.providerUsed, 'local-cpu-docx');
      assert.ok(regDocx.extractedChars > 40);

      const regScan = registerMedia(db, { filePath: scanPdfPath, projectKey: 'proj-docs' });
      assert.equal(regScan.ok, true);
      assert.equal(regScan.status, 'pending');
      assert.equal(regScan.needsVision, true);

      // FTS5 search finds text deep inside DOCX body!
      const hit = searchMedia(db, { query: 'PureNodeZlib', projectKey: 'proj-docs' });
      assert.equal(hit.ok, true);
      assert.equal(hit.mode, 'fts5');
      assert.equal(hit.count, 1);
      assert.equal(hit.items[0].fileName, 'architecture_spec.docx');

      const l1 = getMediaL1(db, regDocx.sha256);
      assert.equal(l1.ok, true);
      assert.match(l1.extractedMd, /PureNodeZlib/);

      // Knowledge directory indexing auto-indexes DOCX/XLSX/PPTX/PDF into messages_fts
      const kbStats = indexKnowledgeDirs(db, {}, { dirs: [{ dir: tmpDir, projectKey: 'proj-docs' }] });
      assert.ok(kbStats.updated >= 5, `expected >= 5 office/html/csv docs indexed, got ${kbStats.updated}`);
      const msgHits = db.prepare(`SELECT session_title FROM messages_fts WHERE messages_fts MATCH '"LatencyMetrics" OR "PureNodeZlib" OR "Shared"'`).all();
      assert.ok(msgHits.length >= 3, `expected >= 3 knowledge FTS hits, got ${msgHits.length}`);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
