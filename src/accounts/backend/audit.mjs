export function queryAudit(b, query, check) {
  const where = [],
    params = [];
  const term = String(b.keyword || '')
    .trim()
    .slice(0, 100);
  if (term) {
    const codes = Array.isArray(b.codes) ? b.codes.filter((c) => typeof c === 'string').slice(0, 30) : [];
    where.push(
      '(instr(lower(actor),lower(?)) OR instr(lower(action),lower(?)) OR instr(lower(target),lower(?))' +
        (codes.length ? ' OR action IN (' + codes.map(() => '?').join(',') + ')' : '') +
        ')',
    );
    params.push(term, term, term, ...codes);
  }
  for (const [key, comparison] of [
    ['start', '>='],
    ['end', '<='],
  ]) {
    if (!b[key]) continue;
    check(/^\d{4}-\d{2}-\d{2}$/.test(b[key]), '日期无效');
    where.push("date(time,'localtime') " + comparison + ' ?');
    params.push(b[key]);
  }
  check(!b.start || !b.end || b.start <= b.end, '开始日期不能晚于结束日期');
  const sql = ' FROM audit' + (where.length ? ' WHERE ' + where.join(' AND ') : '');
  const total = query('SELECT count(*) AS total' + sql).get(...params).total;
  const size = 50,
    pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(b.page) ? b.page : 1));
  const audit = query('SELECT *' + sql + ' ORDER BY rowid DESC LIMIT ? OFFSET ?').all(
    ...params,
    size,
    (page - 1) * size,
  );
  return { audit, total, page, pages };
}
