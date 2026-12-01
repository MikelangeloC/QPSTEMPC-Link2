/**
 * Safe SQLite FTS5 query builder.
 * Tokenizes arbitrary user input into quoted prefix terms (e.g. `"lucena"* "juan"*`)
 * so special characters (`"`, `*`, `-`, `@`, `+`, `OR`, `NEAR`) can never trigger
 * FTS5 syntax errors or operator injection.
 */
export function buildFtsMatchQuery(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/["'^*():;{}[\]\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;

  const tokens = cleaned
    .split(' ')
    .map((t) => t.replace(/^[-+]+/, '').trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return null;

  return tokens
    .slice(0, 8)
    .map((t) => `"${t.replace(/"/g, '""')}"*`)
    .join(' ');
}
