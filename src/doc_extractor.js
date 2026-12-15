import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const DOC_EXTRACTABLE_EXTS = new Set([
  '.pdf', '.docx', '.xlsx', '.pptx', '.html', '.htm', '.csv', '.tsv',
]);

const MAX_DOC_BYTES = 15 * 1024 * 1024;
const MAX_ZIP_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_MD_CHARS = 120_000;
const PDF_MIN_CHARS_PER_PAGE = 40;

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    });
}

function decodeHtmlEntities(str) {
  return decodeXmlEntities(
    String(str || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&mdash;/gi, ' — ')
      .replace(/&ndash;/gi, ' – ')
      .replace(/&laquo;/gi, '«')
      .replace(/&raquo;/gi, '»')
      .replace(/&copy;/gi, '©')
  );
}

/**
 * Minimal pure-Node ZIP central-directory reader (zero external dependencies).
 * Supports stored (method 0) and deflate (method 8) with zip-bomb caps.
 */
export function readZipEntries(buf, filterFn = null) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) return new Map();
  // Locate End of Central Directory (0x06054b50) within last 66KB
  const minPos = Math.max(0, buf.length - 65557);
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) return new Map();

  const cdCount = buf.readUInt16LE(eocdPos + 10);
  const cdSize = buf.readUInt32LE(eocdPos + 12);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);
  if (cdOffset + cdSize > buf.length) return new Map();

  const entries = new Map();
  let pos = cdOffset;
  for (let idx = 0; idx < cdCount && pos + 46 <= buf.length; idx++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;

    if (filterFn && !filterFn(name)) continue;
    if (uncompSize > MAX_ZIP_ENTRY_BYTES || compSize > MAX_ZIP_ENTRY_BYTES) continue;
    if (localHeaderOffset + 30 > buf.length) continue;
    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) continue;

    const rawSlice = buf.subarray(dataStart, dataEnd);
    try {
      if (method === 0) {
        entries.set(name, rawSlice);
      } else if (method === 8) {
        const inflated = zlib.inflateRawSync(rawSlice, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
        entries.set(name, inflated);
      }
    } catch {}
  }
  return entries;
}

function escapePipeCell(val) {
  return String(val ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

function rowsToMarkdownTable(rows) {
  const clean = rows.filter((r) => Array.isArray(r) && r.some((c) => String(c || '').trim()));
  if (!clean.length) return '';
  const colCount = Math.min(24, Math.max(...clean.map((r) => r.length)));
  if (!colCount) return '';
  const pad = (r) => {
    const out = [];
    for (let i = 0; i < colCount; i++) out.push(escapePipeCell(r[i] ?? ''));
    return `| ${out.join(' | ')} |`;
  };
  const header = pad(clean[0]);
  const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
  const body = clean.slice(1).map(pad);
  return [header, sep, ...body].join('\n');
}

function extractParagraphXmlText(xmlChunk) {
  const withBreaks = String(xmlChunk || '')
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n');
  const parts = [];
  for (const m of withBreaks.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join('').replace(/[ \t]+\n/g, '\n').trim();
}

function extractDocxFromBuffer(buf) {
  const entries = readZipEntries(buf, (n) => /^word\/(?:document|footnotes|endnotes)\.xml$/i.test(n));
  const docBuf = entries.get('word/document.xml');
  if (!docBuf) return { ok: false, error: 'Missing word/document.xml' };
  const xml = docBuf.toString('utf8');
  const bodyMatch = xml.match(/<w:body[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : xml;

  const blocks = [];
  const headings = [];
  const tokenRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  for (const m of bodyXml.matchAll(tokenRe)) {
    const chunk = m[0];
    if (chunk.startsWith('<w:tbl')) {
      const rows = [];
      for (const tr of chunk.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)) {
        const cells = [];
        for (const tc of tr[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)) {
          const pTexts = [];
          for (const p of tc[1].matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
            const t = extractParagraphXmlText(p[0]);
            if (t) pTexts.push(t);
          }
          cells.push(pTexts.join(' '));
        }
        if (cells.length) rows.push(cells);
      }
      const mdTable = rowsToMarkdownTable(rows);
      if (mdTable) blocks.push(mdTable);
      continue;
    }

    const txt = extractParagraphXmlText(chunk);
    if (!txt) continue;
    const styleM = chunk.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
    const styleVal = styleM ? styleM[1] : '';
    const hMatch = styleVal.match(/^(?:Heading|Заголовок|Title)\s*(\d)?$/i);
    if (hMatch) {
      const level = Math.max(1, Math.min(4, Number(hMatch[1] || 1)));
      headings.push({ level, title: txt.slice(0, 120) });
      blocks.push(`${'#'.repeat(level)} ${txt}`);
    } else if (/<w:numPr\b/.test(chunk)) {
      blocks.push(`- ${txt}`);
    } else {
      blocks.push(txt);
    }
  }

  const markdown = blocks.join('\n\n').slice(0, MAX_MD_CHARS).trim();
  return {
    ok: Boolean(markdown),
    format: 'docx',
    markdown,
    headings: headings.slice(0, 60),
    provider: 'local-cpu-docx',
    needsVision: false,
  };
}

function excelColToIndex(ref) {
  const letters = String(ref || '').replace(/\d+/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function extractXlsxFromBuffer(buf) {
  const entries = readZipEntries(buf, (n) => (
    n === 'xl/sharedStrings.xml'
    || n === 'xl/workbook.xml'
    || /^xl\/worksheets\/sheet\d+\.xml$/i.test(n)
  ));
  const sharedStrings = [];
  const ssBuf = entries.get('xl/sharedStrings.xml');
  if (ssBuf) {
    const ssXml = ssBuf.toString('utf8');
    for (const si of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      const parts = [];
      for (const t of si[1].matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g)) {
        parts.push(decodeXmlEntities(t[1]));
      }
      sharedStrings.push(parts.join(''));
    }
  }

  const sheetNames = [];
  const wbBuf = entries.get('xl/workbook.xml');
  if (wbBuf) {
    const wbXml = wbBuf.toString('utf8');
    for (const s of wbXml.matchAll(/<sheet\b[^>]*name="([^"]+)"/g)) {
      sheetNames.push(decodeXmlEntities(s[1]));
    }
  }

  const sheetKeys = [...entries.keys()]
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number((a.match(/sheet(\d+)\.xml/i) || [])[1] || 0);
      const nb = Number((b.match(/sheet(\d+)\.xml/i) || [])[1] || 0);
      return na - nb;
    })
    .slice(0, 16);

  if (!sheetKeys.length) return { ok: false, error: 'No worksheets found in XLSX' };

  const blocks = [];
  const headings = [];
  for (let sIdx = 0; sIdx < sheetKeys.length; sIdx++) {
    const sheetXml = entries.get(sheetKeys[sIdx]).toString('utf8');
    const name = sheetNames[sIdx] || `Sheet ${sIdx + 1}`;
    const rows = [];
    for (const rowM of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= 400) break;
      const cells = [];
      for (const cM of rowM[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = cM[1] || '';
        const body = cM[2] || '';
        const refM = attrs.match(/\br="([A-Z]+\d+)"/i);
        const typeM = attrs.match(/\bt="([^"]+)"/i);
        const colIdx = refM ? excelColToIndex(refM[1]) : cells.length;
        const cType = typeM ? typeM[1] : '';
        let val = '';
        if (cType === 's') {
          const vM = body.match(/<v>(\d+)<\/v>/);
          if (vM) val = sharedStrings[Number(vM[1])] ?? '';
        } else if (cType === 'inlineStr') {
          const parts = [];
          for (const t of body.matchAll(/<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g)) parts.push(decodeXmlEntities(t[1]));
          val = parts.join('');
        } else {
          const vM = body.match(/<v>([\s\S]*?)<\/v>/);
          if (vM) val = decodeXmlEntities(vM[1]);
        }
        if (colIdx < 32) cells[colIdx] = val;
      }
      if (cells.some((v) => String(v || '').trim())) rows.push(cells);
    }
    const tableMd = rowsToMarkdownTable(rows);
    if (tableMd) {
      headings.push({ level: 2, title: name.slice(0, 120) });
      blocks.push(`## ${name}\n\n${tableMd}`);
    }
  }

  const markdown = blocks.join('\n\n').slice(0, MAX_MD_CHARS).trim();
  return {
    ok: Boolean(markdown),
    format: 'xlsx',
    markdown,
    headings,
    sheetCount: sheetKeys.length,
    provider: 'local-cpu-xlsx',
    needsVision: false,
  };
}

function extractDrawingTextRuns(xml) {
  const paras = [];
  for (const p of String(xml || '').matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const parts = [];
    for (const t of p[1].matchAll(/<a:t(?:\s+[^>]*)?>([\s\S]*?)<\/a:t>/g)) {
      parts.push(decodeXmlEntities(t[1]));
    }
    const line = parts.join('').replace(/\s+/g, ' ').trim();
    if (line) paras.push(line);
  }
  return paras;
}

function extractPptxFromBuffer(buf) {
  const entries = readZipEntries(buf, (n) => /^ppt\/(?:slides\/slide|notesSlides\/notesSlide)\d+\.xml$/i.test(n));
  const slideKeys = [...entries.keys()]
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number((a.match(/slide(\d+)\.xml/i) || [])[1] || 0);
      const nb = Number((b.match(/slide(\d+)\.xml/i) || [])[1] || 0);
      return na - nb;
    })
    .slice(0, 120);

  if (!slideKeys.length) return { ok: false, error: 'No slides found in PPTX' };

  const blocks = [];
  const headings = [];
  for (const sk of slideKeys) {
    const num = Number((sk.match(/slide(\d+)\.xml/i) || [])[1] || 0);
    const lines = extractDrawingTextRuns(entries.get(sk).toString('utf8'));
    const noteBuf = entries.get(`ppt/notesSlides/notesSlide${num}.xml`);
    const notes = noteBuf ? extractDrawingTextRuns(noteBuf.toString('utf8')).filter((l) => l !== String(num)) : [];
    if (!lines.length && !notes.length) continue;
    const slideTitle = lines[0] ? `Slide ${num}: ${lines[0].slice(0, 96)}` : `Slide ${num}`;
    headings.push({ level: 2, title: slideTitle });
    const bodyLines = lines.slice(1).map((l) => `- ${l}`);
    const noteBlock = notes.length ? `\n\n> Notes: ${notes.join(' ')}` : '';
    blocks.push(`## ${slideTitle}${bodyLines.length ? '\n\n' + bodyLines.join('\n') : ''}${noteBlock}`);
  }

  const markdown = blocks.join('\n\n').slice(0, MAX_MD_CHARS).trim();
  return {
    ok: Boolean(markdown),
    format: 'pptx',
    markdown,
    headings: headings.slice(0, 60),
    slideCount: slideKeys.length,
    provider: 'local-cpu-pptx',
    needsVision: false,
  };
}

function parseCsvRows(text, delim = ',') {
  const rows = [];
  let cur = [];
  let field = '';
  let inQuotes = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      cur.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      cur.push(field.trim());
      if (cur.some(Boolean)) rows.push(cur);
      cur = [];
      field = '';
      if (rows.length >= 400) break;
    } else {
      field += ch;
    }
  }
  if (field.length || cur.length) {
    cur.push(field.trim());
    if (cur.some(Boolean)) rows.push(cur);
  }
  return rows;
}

function extractCsvFromBuffer(buf, ext) {
  const text = buf.toString('utf8');
  const delim = ext === '.tsv' ? '\t' : (text.split(/\r?\n/)[0]?.includes(';') && !text.split(/\r?\n/)[0]?.includes(',') ? ';' : ',');
  const rows = parseCsvRows(text, delim);
  const markdown = rowsToMarkdownTable(rows).slice(0, MAX_MD_CHARS).trim();
  return {
    ok: Boolean(markdown),
    format: ext === '.tsv' ? 'tsv' : 'csv',
    markdown,
    headings: [],
    rowCount: rows.length,
    provider: 'local-cpu-csv',
    needsVision: false,
  };
}

function extractHtmlFromBuffer(buf) {
  let html = buf.toString('utf8')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const headings = [];
  html = html.replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => {
    const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (clean) headings.push({ level: Number(lvl), title: clean.slice(0, 120) });
    return `\n\n${'#'.repeat(Number(lvl))} ${clean}\n\n`;
  });
  html = html
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()}`)
    .replace(/<\/(?:p|div|section|article|tr|br|header|footer|main)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');
  const markdown = decodeHtmlEntities(html)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_MD_CHARS);
  return {
    ok: Boolean(markdown),
    format: 'html',
    markdown,
    headings: headings.slice(0, 60),
    provider: 'local-cpu-html',
    needsVision: false,
  };
}

function decodePdfLiteralString(raw) {
  const bytes = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      bytes.push(raw.charCodeAt(i) & 0xff);
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === 'n') bytes.push(0x0a);
    else if (next === 'r') bytes.push(0x0d);
    else if (next === 't') bytes.push(0x09);
    else if (next === 'b') bytes.push(0x08);
    else if (next === 'f') bytes.push(0x0c);
    else if (next === '\r') { if (raw[i + 1] === '\n') i++; }
    else if (next === '\n') { /* line continuation */ }
    else if (next >= '0' && next <= '7') {
      let oct = next;
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      bytes.push(parseInt(oct, 8) & 0xff);
    } else {
      bytes.push(next.charCodeAt(0) & 0xff);
    }
  }
  const b = Buffer.from(bytes);
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < b.length; i += 2) out += String.fromCharCode((b[i] << 8) | b[i + 1]);
    return out;
  }
  return b.toString('latin1');
}

function parseToUnicodeCMap(streamText, cmap) {
  if (!streamText.includes('beginbfchar') && !streamText.includes('beginbfrange')) return;
  const hexToStr = (hex) => {
    const clean = hex.length % 2 ? '0' + hex : hex;
    let out = '';
    for (let i = 0; i < clean.length; i += 4) {
      const slice = clean.slice(i, i + 4);
      const cp = parseInt(slice, 16);
      if (Number.isFinite(cp) && cp > 0) out += String.fromCharCode(cp);
    }
    return out;
  };
  for (const blk of streamText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      cmap.set(m[1].toUpperCase(), hexToStr(m[2]));
    }
  }
  for (const blk of streamText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const start = parseInt(m[1], 16);
      const end = parseInt(m[2], 16);
      const dstStart = parseInt(m[3], 16);
      const keyLen = m[1].length;
      if (end - start > 512 || end < start) continue;
      for (let code = start; code <= end; code++) {
        const k = code.toString(16).toUpperCase().padStart(keyLen, '0');
        cmap.set(k, String.fromCodePoint(dstStart + (code - start)));
      }
    }
  }
}

function decodePdfHexString(hexRaw, cmap) {
  const clean = String(hexRaw || '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  if (cmap.size > 0) {
    // Try 4-hex-digit (2-byte CID) then 2-hex-digit (1-byte) CMap lookup
    let out = '';
    let matched = false;
    for (let i = 0; i < clean.length; ) {
      const h4 = i + 4 <= clean.length ? clean.slice(i, i + 4) : '';
      if (h4 && cmap.has(h4)) { out += cmap.get(h4); i += 4; matched = true; continue; }
      const h2 = i + 2 <= clean.length ? clean.slice(i, i + 2) : '';
      if (h2 && cmap.has(h2)) { out += cmap.get(h2); i += 2; matched = true; continue; }
      i += 2;
    }
    if (matched) return out;
  }
  const padded = clean.length % 2 ? clean + '0' : clean;
  const b = Buffer.from(padded, 'hex');
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < b.length; i += 2) out += String.fromCharCode((b[i] << 8) | b[i + 1]);
    return out;
  }
  return b.toString('latin1');
}

function extractTextFromPdfContentStream(content, cmap) {
  const chunks = [];
  for (const bt of content.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)) {
    const block = bt[1];
    let curLine = '';
    // Tokenize literal strings (...), hex strings <...>, TJ arrays [...], and text operators
    let i = 0;
    const len = block.length;
    const flushLine = () => {
      const trimmed = curLine.replace(/\s+/g, ' ').trim();
      if (trimmed) chunks.push(trimmed);
      curLine = '';
    };
    const readLiteral = () => {
      let depth = 1;
      let s = '';
      i++; // skip '('
      while (i < len && depth > 0) {
        const ch = block[i++];
        if (ch === '\\') { s += '\\' + (block[i++] || ''); continue; }
        if (ch === '(') { depth++; s += ch; }
        else if (ch === ')') { depth--; if (depth > 0) s += ch; }
        else s += ch;
      }
      return decodePdfLiteralString(s);
    };
    const readHex = () => {
      let s = '';
      i++; // skip '<'
      while (i < len && block[i] !== '>') s += block[i++];
      if (block[i] === '>') i++;
      return decodePdfHexString(s, cmap);
    };
    const pendingStrings = [];
    while (i < len) {
      const ch = block[i];
      if (ch === '(') {
        pendingStrings.push(readLiteral());
      } else if (ch === '<' && block[i + 1] !== '<') {
        pendingStrings.push(readHex());
      } else if (ch === '[') {
        i++;
        let arrText = '';
        while (i < len && block[i] !== ']') {
          if (block[i] === '(') arrText += readLiteral();
          else if (block[i] === '<' && block[i + 1] !== '<') arrText += readHex();
          else if (block[i] === '-' || (block[i] >= '0' && block[i] <= '9')) {
            let numStr = '';
            while (i < len && /[-+0-9.]/.test(block[i])) numStr += block[i++];
            const kerning = Number(numStr);
            if (Number.isFinite(kerning) && kerning < -140) arrText += ' ';
          } else i++;
        }
        if (block[i] === ']') i++;
        pendingStrings.push(arrText);
      } else if (/[A-Za-z*'"]/.test(ch)) {
        let op = '';
        while (i < len && /[A-Za-z0-9*'"]/.test(block[i])) op += block[i++];
        if (op === 'Tj' || op === 'TJ') {
          if (pendingStrings.length) curLine += pendingStrings.pop();
          pendingStrings.length = 0;
        } else if (op === "'" || op === '"') {
          flushLine();
          if (pendingStrings.length) curLine += pendingStrings.pop();
          pendingStrings.length = 0;
        } else if (op === 'Td' || op === 'TD' || op === 'T*' || op === 'Tm') {
          flushLine();
        }
      } else {
        i++;
      }
    }
    flushLine();
  }
  return chunks.join('\n');
}

function extractPdfFromBuffer(buf) {
  const latin = buf.toString('latin1');
  if (!latin.startsWith('%PDF-')) return { ok: false, error: 'Not a PDF header' };

  const pageMatches = latin.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);

  const streams = [];
  let cursor = 0;
  while (cursor < buf.length && streams.length < 400) {
    const sIdx = buf.indexOf('stream', cursor, 'latin1');
    if (sIdx < 0) break;
    // Check dictionary preceding stream for /FlateDecode
    const dictSlice = latin.slice(Math.max(0, sIdx - 512), sIdx);
    const isFlate = /\/FlateDecode\b/.test(dictSlice);
    const isImage = /\/Subtype\s*\/Image\b/.test(dictSlice);
    let dataStart = sIdx + 6;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a || buf[dataStart] === 0x0d) dataStart += 1;
    const eIdx = buf.indexOf('endstream', dataStart, 'latin1');
    if (eIdx < 0) break;
    cursor = eIdx + 9;
    if (isImage || eIdx - dataStart > MAX_ZIP_ENTRY_BYTES) continue;
    const raw = buf.subarray(dataStart, eIdx);
    if (isFlate) {
      try {
        streams.push(zlib.inflateSync(raw, { maxOutputLength: MAX_ZIP_ENTRY_BYTES }).toString('latin1'));
      } catch {
        try {
          streams.push(zlib.inflateRawSync(raw, { maxOutputLength: MAX_ZIP_ENTRY_BYTES }).toString('latin1'));
        } catch {}
      }
    } else {
      streams.push(raw.toString('latin1'));
    }
  }

  const cmap = new Map();
  for (const st of streams) parseToUnicodeCMap(st, cmap);

  const textParts = [];
  for (const st of streams) {
    if (!st.includes('BT') || !st.includes('ET')) continue;
    const extracted = extractTextFromPdfContentStream(st, cmap);
    if (extracted) textParts.push(extracted);
  }

  const markdown = textParts
    .join('\n\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_MD_CHARS);

  const readableChars = (markdown.match(/[\p{L}\d]/gu) || []).length;
  const charsPerPage = Math.round(readableChars / pageCount);
  const needsVision = charsPerPage < PDF_MIN_CHARS_PER_PAGE;

  return {
    ok: true,
    format: 'pdf',
    markdown: needsVision ? '' : markdown,
    headings: [],
    pageCount,
    charsPerPage,
    needsVision,
    provider: needsVision ? 'needs-vision' : 'local-cpu-pdf',
  };
}

/**
 * Pure-Node CPU document-to-Markdown extractor (zero Python, zero GPU, zero external packages).
 * Supports PDF (born-digital with automatic scan detection < 40 chars/page -> needsVision),
 * DOCX, XLSX, PPTX, HTML, CSV, and TSV in 5–150ms.
 */
export function extractDocumentToMarkdown(filePath, opts = {}) {
  const t0 = Date.now();
  const absPath = path.resolve(String(filePath || ''));
  const ext = path.extname(absPath).toLowerCase();
  if (!DOC_EXTRACTABLE_EXTS.has(ext)) {
    return { ok: false, error: `Unsupported document extension: ${ext}`, elapsedMs: Date.now() - t0 };
  }
  if (!fs.existsSync(absPath)) {
    return { ok: false, error: `File not found: ${absPath}`, elapsedMs: Date.now() - t0 };
  }
  const stat = fs.statSync(absPath);
  const maxBytes = Number(opts.maxBytes || MAX_DOC_BYTES);
  if (!stat.isFile() || stat.size === 0 || stat.size > maxBytes) {
    return { ok: false, error: `File size out of bounds (${stat.size} bytes)`, elapsedMs: Date.now() - t0 };
  }

  let buf;
  try {
    buf = fs.readFileSync(absPath);
  } catch (err) {
    return { ok: false, error: String(err?.message || err), elapsedMs: Date.now() - t0 };
  }

  let res;
  if (ext === '.docx') res = extractDocxFromBuffer(buf);
  else if (ext === '.xlsx') res = extractXlsxFromBuffer(buf);
  else if (ext === '.pptx') res = extractPptxFromBuffer(buf);
  else if (ext === '.pdf') res = extractPdfFromBuffer(buf);
  else if (ext === '.html' || ext === '.htm') res = extractHtmlFromBuffer(buf);
  else res = extractCsvFromBuffer(buf, ext);

  const md = String(res?.markdown || '').trim();
  const headPreview = Array.isArray(res?.headings) && res.headings.length
    ? `Sections: ${res.headings.slice(0, 6).map((h) => h.title).join(' · ')}. `
    : '';
  const summary = md ? `${headPreview}${md.replace(/\s+/g, ' ').trim()}`.slice(0, 420) : '';

  return {
    ...res,
    summary,
    elapsedMs: Date.now() - t0,
  };
}
