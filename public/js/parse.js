// Matndan test ajratish. Qabul qiladi: "1. Savol", "A) variant", to'g'ri javob oldida yoki oxirida * yoki "Javob: B", "Izoh: ..."
export function parseText(src) {
  const out = []; let q = null, last = null;
  const add = () => { if (q && (q.text || q.options.length)) out.push(q); };
  for (const raw of String(src || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) { last = last === 'explanation' ? null : last; continue; }
    const num = /^(?:savol\s*)?(\d{1,3})\s*[.)]\s*(?![\d])(.*)$/i.exec(line);
    const opt = /^([*+#]?)\s*([A-Ha-hАБВГДЕабвгде])\s*[).]\s*(.+)$/.exec(line);
    const ans = /^(?:to'g'ri\s+)?(?:javob|javobi|ответ|answer)\s*[:\-–]\s*(.+)$/i.exec(line);
    const exp = /^(?:izoh|tahlil|yechim|yechimi|пояснение|explanation)\s*[:\-–]\s*(.*)$/i.exec(line);
    if (num && !(q && opt)) { add(); q = { kind: 'choice', text: num[2].trim(), options: [], correct: -1, answers: [], explanation: '' }; last = 'text'; continue; }
    if (!q) { q = { kind: 'choice', text: line, options: [], correct: -1, answers: [], explanation: '' }; last = 'text'; continue; }
    if (opt) {
      let t = opt[3].trim(), right = !!opt[1];
      if (/\s*(\*|\(\+\)|✓|✅)$/.test(t)) { right = true; t = t.replace(/\s*(\*|\(\+\)|✓|✅)$/, ''); }
      if (right) q.correct = q.options.length;
      q.options.push(t); last = 'option'; continue;
    }
    if (ans) {
      const a = ans[1].trim(), m = /^([A-Ha-hАБВГДЕабвгде])\s*[).]?$/.exec(a);
      if (m && q.options.length) { const ch = m[1].toUpperCase(), i = 'ABCDEFGH'.indexOf(ch); q.correct = i >= 0 ? i : 'АБВГДЕ'.indexOf(ch); }
      else if (!q.options.length) { q.kind = 'open'; q.answers = a.split(/\s*[;|]\s*/).filter(Boolean); }
      else { const i = q.options.findIndex((o) => o.toLowerCase() === a.toLowerCase()); if (i >= 0) q.correct = i; }
      last = null; continue;
    }
    if (exp) { q.explanation = exp[1]; last = 'explanation'; continue; }
    if (last === 'text') q.text += (q.text ? '\n' : '') + line;
    else if (last === 'option') q.options[q.options.length - 1] += ' ' + line;
    else if (last === 'explanation') q.explanation += (q.explanation ? '\n' : '') + line;
  }
  add();
  return out.map((x) => ({ ...x, correct: x.correct < x.options.length ? x.correct : -1 }));
}
