// Offline, explicitly selected pair only. No automatic scan or write on import.
// Pass a read-only DatabaseSync for preview. Use the returned digest to confirm
// a merge, or the new digest to undo it while both versions remain unchanged.
import { createHash } from 'node:crypto';
import { projectCardContent } from './card_content.js';
import { disambiguateDefects, reportFromRow, sameReport } from './topic_reconciliation.js';

const actor = 'crossmem:merge-pair';
const open = new Set(['active_defect_subtask', 'foreground_active', 'parked_needs_return']);
const unique = items => [...new Map(items.map(item => [JSON.stringify(item), item])).values()];
const join = (...parts) => unique(parts.filter(Boolean)).join('\n\n');
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const requireValid = (condition, reason) => { if (!condition) throw new Error(reason); };

function preparePair(a,b) {
  const subject = reportFromRow(a), other = reportFromRow(b);
  requireValid(subject && other && a.kind === 'fact' && open.has(a.state) && open.has(b.state)
    && !a.superseded_by && !b.superseded_by && !a.interrupted_by && !b.interrupted_by
    && a.last_session_uid && a.last_session_uid === b.last_session_uid
    && (!b.parent_topic_id || a.parent_topic_id === b.parent_topic_id)
    && a.parent_topic_id !== b.topic_id
    && sameReport(subject,other,{requireEvidence:true}), 'incompatible_or_protected');
  const x = JSON.parse(a.layer3_json), y = JSON.parse(b.layer3_json);
  requireValid(x.derivedBody && y.derivedBody, 'independent_text');
  // Avoid renumbering the winner's facts. Identical statements retain all
  // originating turns. Similar but nonidentical statements remain independent.
  const facts = new Map();
  for (const fact of [...x.canonFacts, ...y.canonFacts]) {
    requireValid(typeof fact.text === 'string' && fact.text.trim(), 'invalid_fact');
    const prior = facts.get(fact.text);
    if (prior) prior.steps = unique([...prior.steps,...(fact.steps || [])]);
    else facts.set(fact.text, {...fact, id:'F' + (facts.size+1), steps:fact.steps || []});
  }
  const merged = [...facts.values()];
  const defects = new Map();
  for (const defect of [...x.knownDefects, ...disambiguateDefects(x.knownDefects,y.knownDefects)]) {
    const key = defect.title.trim().toLowerCase();
    const old = defects.get(key);
    requireValid(!old || old.status === defect.status && old.targetVersion === defect.targetVersion
      && old.approvedByOperator === defect.approvedByOperator, 'conflicting_defects');
    if (old) {
      old.description = join(old.description,defect.description);
      old.resolutionNote = join(old.resolutionNote,defect.resolutionNote);
    } else {
      const { defect_id, ...stored } = defect;
      defects.set(key,stored);
    }
  }
  const content = projectCardContent({
    existing:a, previous:x, title:a.title, facts:merged, edits:[], automated:true, clean:s=>s,
    params:{
      layer2Summary:join(a.layer2_summary,b.layer2_summary),
      fullDetail:x.detail || y.detail ? join(x.detail || a.layer2_summary,y.detail || b.layer2_summary) : '',
      goal:join(x.goal,y.goal), rationale:join(x.rationale,y.rationale),
      nextSteps:unique([...x.nextSteps,...y.nextSteps]),
    },
  });
  const layer3 = { ...x, fullText:content.fullText, autoSummary:content.autoSummary, goal:content.goal,
    rationale:content.rationale, nextSteps:content.nextSteps, canonFacts:merged, knownDefects:[...defects.values()],
    ...(content.detail ? {detail:content.detail} : {}),
    transformationLineage:[...x.transformationLineage, 'v' + (a.version+1) + ' ← ' + b.topic_id + ' v' + b.version],
  };
  const combine = key => JSON.stringify(unique([...JSON.parse(a[key]), ...JSON.parse(b[key])]));
  return {
    ...a, layer2_summary:content.layer2, layer3_json:JSON.stringify(layer3),
    source_anchors_json:combine('source_anchors_json'), linked_files_json:combine('linked_files_json'),
    linked_media_json:combine('linked_media_json'),
  };
}

// Restrict mutations to the merged projections and archival pointer. Reusing
// the ordinary turn saver here would advance touch clocks and alter other
// graph edges. Both original rows and their graph edges stay addressable.
function writeRevision(db,row,reason,now) {
  const update = db.prepare(`UPDATE chronicle_topics SET layer2_summary=?, layer3_json=?,
      source_anchors_json=?, linked_files_json=?, linked_media_json=?, state=?, superseded_by=?,
      closed_at_turn=?, version=version+1, updated_at=? WHERE topic_id=? AND project_key=? AND version=?`)
    .run(row.layer2_summary,row.layer3_json,row.source_anchors_json,row.linked_files_json,
      row.linked_media_json,row.state,row.superseded_by,row.closed_at_turn,now,row.topic_id,row.project_key,row.version);
  requireValid(update.changes === 1,'stale_version');
  const after = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id=?').get(row.topic_id);
  db.prepare(`INSERT INTO chronicle_revisions(topic_id,version,snapshot_json,change_reason,actor,created_at)
    VALUES (?,?,?,?,?,?)`).run(row.topic_id,after.version,JSON.stringify(after),reason,actor,now);
  return after;
}

export function reconcileExistingPair(db,{projectKey,keepId,retireId,mode='preview',confirm}={}) {
  requireValid(['preview','merge','undo'].includes(mode), 'invalid_mode');
  requireValid(projectKey && projectKey !== 'global-unassigned' && keepId && retireId && keepId !== retireId, 'invalid_pair');
  db.exec('SAVEPOINT cm_duplicate_pair');
  try {
    const read = db.prepare("SELECT * FROM chronicle_topics WHERE topic_id=? AND project_key=? AND scope_session_uid=''");
    const a = read.get(keepId,projectKey), b = read.get(retireId,projectKey);
    requireValid(a && b, 'project_or_scope_mismatch');
    const rev = db.prepare('SELECT * FROM chronicle_revisions WHERE topic_id=? AND version=?');
    const history = db.prepare("SELECT 1 FROM chronicle_revisions WHERE topic_id=? AND actor NOT LIKE 'crystallizer:%' LIMIT 1");
    const edge = db.prepare("SELECT * FROM chronicle_links WHERE from_topic_id=? AND to_topic_id=? AND relation='supersedes'");
    const link = edge.get(keepId,retireId);
    const reason = 'Merge ' + retireId + ' into ' + keepId;
    const token = digest([a,b,link]);
    if (mode !== 'preview') requireValid(confirm && confirm === token,'stale_or_missing_confirmation');
    const undo = mode === 'undo';
    const [left,right] = [a,b].map(row => {
      const last = rev.get(row.topic_id,row.version);
      requireValid(last && last.snapshot_json === JSON.stringify(row), 'untracked_change');
      if (!undo) {
        requireValid(!history.get(row.topic_id),'manual_revision');
        return row;
      }
      requireValid(last.actor === actor && last.change_reason === reason, 'not_latest_merge');
      const old = JSON.parse(rev.get(row.topic_id,row.version-1).snapshot_json);
      requireValid(old.topic_id === row.topic_id && old.project_key === projectKey &&
        old.scope_session_uid === '' && old.version === row.version-1, 'invalid_snapshot');
      return {...old, version:row.version};
    });
    if (undo) requireValid(link?.note === reason && b.superseded_by === keepId, 'changed_link');
    else {
      requireValid(!link && !db.prepare('SELECT 1 FROM chronicle_topics WHERE parent_topic_id=? LIMIT 1').get(retireId), 'dependent_topic');
    }
    const winner = undo ? left : preparePair(left,right);
    const loser = undo ? right : {...right, state:'superseded_archived', superseded_by:keepId,
      closed_at_turn:Math.max(a.last_touched_turn,b.last_touched_turn)};
    const body = JSON.parse(winner.layer3_json);
    const result = {
      mode, keepId, retireId, facts:body.canonFacts.length, defects:body.knownDefects.length,
      anchors:JSON.parse(winner.source_anchors_json).length,
    };
    if (mode === 'preview') return {...result, versions:[a.version,b.version], token};
    const now = new Date().toISOString();
    const next = [winner,loser].map(row => writeRevision(db,row,(undo ? 'Undo ' : '') + reason,now));
    if (undo) db.prepare("DELETE FROM chronicle_links WHERE from_topic_id=? AND to_topic_id=? AND relation='supersedes' AND note=?")
      .run(keepId,retireId,reason);
    else db.prepare("INSERT INTO chronicle_links(from_topic_id,to_topic_id,relation,note,created_at) VALUES (?,?,'supersedes',?,?)")
      .run(keepId,retireId,reason,now);
    return {...result, versions:next.map(r=>r.version), ...(!undo && {undoToken:digest([...next,edge.get(keepId,retireId)])})};
  } catch (err) {
    db.exec('ROLLBACK TO cm_duplicate_pair');
    throw err;
  } finally {
    db.exec('RELEASE cm_duplicate_pair');
  }
}
