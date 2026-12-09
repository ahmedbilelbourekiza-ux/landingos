/* BS.7 — used by the «label» look (components/brand-site/brand-home-label.tsx). */

/**
 * A lab line → its headline number and the rest. «السكروز 3.22%، والحد أقل
 * من 5%» → «3.22%» + «والحد أقل من 5%»; «Citrus (زهر البرتقال) 75%» → «75%»
 * + «Citrus (زهر البرتقال)». A line with no percentage is shown whole. The
 * words are the brand's own; this only decides which part is printed large.
 */
export function splitStat(line: string, key?: string): { big: string | null; rest: string } {
  const m = /\d+(?:[.,]\d+)?\s?%/.exec(line);
  if (!m) return { big: null, rest: line.trim() };
  let rest = line.slice(0, m.index) + line.slice(m.index + m[0].length);
  if (key && rest.trimStart().startsWith(key)) rest = rest.trimStart().slice(key.length);
  rest = rest.replace(/^[\s،,:·-]+|[\s،,:·-]+$/g, "").replace(/\s{2,}/g, " ");
  return { big: m[0].replace(/\s/g, ""), rest };
}
