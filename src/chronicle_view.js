// A read-only projection. Never forward UI filters as the session's memory policy.
export function chronicleViewOptions(raw = {}) {
  const read = key => raw instanceof URLSearchParams ? raw.get(key) : raw[key];
  const viewScope = read('viewScope');
  if (!['all', 'project', 'chat'].includes(viewScope)) return {};
  const viewPlane = read('viewPlane');
  return {
    viewScope,
    ...(read('cardId') ? { cardId: String(read('cardId')).slice(0, 128) } : {}),
    ...(read('cardId') && read('sourceAnchorIndex') != null && /^\d{1,8}$/.test(String(read('sourceAnchorIndex')))
      ? { sourceAnchorIndex: Number(read('sourceAnchorIndex')), sourceOffset: Math.max(0, Math.trunc(Number(read('sourceOffset')) || 0)) } : {}),
    viewSource: String(read('viewSource') || 'all').slice(0, 24),
    viewQuery: String(read('viewQuery') || '').trim().slice(0, 300),
    viewPinned: [true, 'true', '1', 1].includes(read('viewPinned')),
    ...(['plane1', 'plane2', 'plane3', 'archive'].includes(viewPlane) ? { viewPlane } : {}),
    offset: Math.max(0, Math.trunc(Number(read('offset')) || 0)),
    limit: Math.min(60, Math.max(10, Math.trunc(Number(read('limit')) || 36))),
  };
}
