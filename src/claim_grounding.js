// Validate a few high-impact, testable claims against the original dialogue.
// This is a guard against unsupported assertions, not a general entailment
// model. A decomposer fragment and a packer summary are never evidence for
// one another. Keep the guard local, with no additional model calls.
const modes = {
  automatic: /(?<![\p{L}\p{N}_])(?:automatic(?:ally)?|automated|автоматическ\p{L}*|автоматом|автоматизирован\p{L}*)(?![\p{L}\p{N}_])/giu,
  manual: /(?<![\p{L}\p{N}_])(?:manually|вручную|в ручном режиме|by hand)(?![\p{L}\p{N}_])/giu,
  released: /(?<![\p{L}\p{N}_])(?:deployed|shipped|released|выкачен[оаы]?|выпущен[оаы]?|разв[её]рнут[оаы]?|запущен[оаы]? в (?:продакшен|промышленную эксплуатацию))(?![\p{L}\p{N}_])/giu,
};
const duration = /(?<![\p{L}\p{N}_.-])(\d+(?:[.,]\d+)?)\s*(days?|день|дня|дней|сутки|суток|hours?|час(?:а|ов)?|minutes?|минут(?:а|ы|у)?|seconds?|секунд(?:а|ы|у)?)(?![\p{L}\p{N}_])/giu;
const negated = /(?:^|\s)(?:not|never|не|без|нет|никакой|unconfirmed|without)(?:\s+\p{L}+){0,2}\s*$/iu;
const uncertain = /(?:^|\s)(?:неизвестно|неясно|не указано|не определено|не подтверждено|не оговорено|unspecified|unknown|unconfirmed|not specified|unclear)(?!\p{L})/iu;

// A rejected extension can borrow a unit only from the immediately preceding
// duration in this clause. It does not authorize using that number as policy.
const declinedExtension = /^\s*[,—]\s*(?:предлагали\s+)?(?:продл(?:ить|евать)|увеличить)\s+до\s+(\d+(?:[.,]\d+)?)(?:\s+предлагали)?\s*,?\s*(?:но\s+)?(?:отказались|отклонили|не\s+согласовали|не\s+утвердили)(?!\p{L})/iu;
function statedAsDeclined(line, start, end) {
  const before = line.slice(0, start);
  const after = line.slice(end);
  return /^\s*(?:предлагали\s*)?[,—-]?\s*(?:но\s+)?(?:отклон[её]н\p{L}*|отклонили|отказались|не\s+(?:согласован\p{L}*|принят\p{L}*|утвержд[её]н\p{L}*))(?!\p{L})/iu.test(after)
    || /(?:отклон[её]н\p{L}*|отклонили|отказались\s+от)\s+(?:\p{L}+\s+){0,8}до\s*$/iu.test(before);
}

function literalClaims(text, evidence = false) {
  const out = new Set();
  for (const part of String(text || '').split(/(?<=[.!?。！？])\s+|[\n;]+/u)) {
    const line = part.trim();
    if (!line || /[?？]$/u.test(line)) continue;
    for (const match of line.matchAll(duration)) {
      const [, amount, unit] = match;
      const kind = /^(?:d|д|сут)/iu.test(unit) ? 'day' : /^(?:h|ч)/iu.test(unit) ? 'hour'
        : /^(?:m|м)/iu.test(unit) ? 'minute' : 'second';
      const end = match.index + match[0].length;
      const key = 'duration:' + kind + ':' + amount.replace(',', '.');
      out.add(statedAsDeclined(line, match.index, end) ? key + ':declined' : key);
      if (evidence) {
        const proposed = declinedExtension.exec(line.slice(end))?.[1];
        if (proposed) out.add('duration:' + kind + ':' + proposed.replace(',', '.') + ':declined');
      }
    }
    if (uncertain.test(line)) continue;
    // Russian commonly expresses a negative release status in the active
    // voice or with the object before the verb. Accept either as negative
    // evidence only. A planned rollout cannot substantiate a shipped one.
    if (/(?:в (?:прод(?:акшен)?|промышленную эксплуатацию)\s+(?:ещ[её]\s+)?не (?:запускали|выкатывали|выпускали|вводили|запущен\p{L}*)|промышленный запуск (?:ещ[её] )?не (?:выполнен|состоялся|проводился)|не (?:запускали|выпускали|выкатывали) в (?:прод(?:акшен)?|промышленную эксплуатацию))(?!\p{L})/iu.test(line)) {
      out.add('released:negative');
    }
    for (const [kind, pattern] of Object.entries(modes)) {
      for (const match of line.matchAll(pattern)) {
        const prefix = line.slice(0, match.index);
        const negative = negated.test(prefix) || /^\s+(?:не\s+|is not\s+)/iu.test(line.slice(match.index + match[0].length));
        if (kind === 'released' && /\b(?:if|when|will be|could be|to be)\s*$/iu.test(prefix)) continue;
        out.add(kind + (negative ? ':negative' : ':positive'));
      }
    }
  }
  return out;
}

function guard(supported) {
  const check = text => {
    const missing = new Set();
    for (const key of literalClaims(text)) {
      if (supported.has(key)) continue;
      missing.add(key.split(':')[0]);
    }
    return [...missing];
  };
  // Existing information can be repeated only within its own target. Never
  // use other subjects from the project index as a source for new claims.
  check.withTarget = prior => {
    const all = new Set(supported);
    for (const key of literalClaims(prior, true)) {
      if (supported.has(key + ':declined')) continue;
      const [kind, polarity] = key.split(':');
      const opposite = kind + (polarity === 'positive' ? ':negative' : ':positive');
      if (!supported.has(opposite)) all.add(key);
    }
    return guard(all);
  };
  return check;
}

export function createClaimGuard(evidence) {
  return guard(literalClaims(evidence, true));
}

export function unsupportedClaimKinds(text, evidence) {
  return createClaimGuard(evidence)(text);
}
