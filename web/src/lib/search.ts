const POLISH_CHAR_MAP: Record<string, string> = {
  "ą": "a",
  "ć": "c",
  "ę": "e",
  "ł": "l",
  "ń": "n",
  "ó": "o",
  "ś": "s",
  "ź": "z",
  "ż": "z",
};

export function foldText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (ch) => POLISH_CHAR_MAP[ch] ?? ch)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Optimal String Alignment (restricted Damerau-Levenshtein) distance.
 * Counts adjacent transpositions (e.g. "pyhton" -> "python") as 1 edit.
 */
function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0)
  );

  for (let i = 0; i <= lenA; i += 1) dp[i][0] = i;
  for (let j = 0; j <= lenB; j += 1) dp[0][j] = j;

  for (let i = 1; i <= lenA; i += 1) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[lenA][lenB];
}

function maxEditsForToken(len: number): number {
  if (len <= 2) return 0;
  if (len <= 5) return 1;
  return 2;
}

function tokenMatchesTarget(token: string, foldedTarget: string, words: string[]): boolean {
  if (foldedTarget.includes(token)) {
    return true;
  }

  const maxDist = maxEditsForToken(token.length);
  if (maxDist === 0) {
    return false;
  }

  for (const word of words) {
    if (!word) continue;
    if (damerauLevenshtein(token, word, maxDist) <= maxDist) {
      return true;
    }
    // Prefix-fuzzy match when typing part of a longer word (e.g. "kubernt" -> "kubernetes")
    if (token.length >= 4 && word.length > token.length) {
      const prefixDist = 1;
      const prefix = word.slice(0, token.length);
      if (damerauLevenshtein(token, prefix, prefixDist) <= prefixDist) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Typo-tolerant search across job title and company name.
 * Every whitespace-separated token in `query` must match either `title` or `company`.
 */
export function matchesOfferSearch(
  title: string,
  company: string,
  query: string
): boolean {
  const foldedQuery = foldText(query).trim();
  if (!foldedQuery) return true;

  const tokens = foldedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const foldedTarget = foldText(`${title} ${company}`);
  const words = foldedTarget.split(/[^a-z0-9]+/).filter(Boolean);

  return tokens.every((token) => tokenMatchesTarget(token, foldedTarget, words));
}
