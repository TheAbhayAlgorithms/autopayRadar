/**
 * Fuzzy name matching and merchant lookalike/normalisation utilities for M3, M4, M5, M11.
 */

const HONORIFICS = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'shri', 'smt', 'kumar', 'kumari']);

export function normalizePersonName(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0 && !HONORIFICS.has(t));
}

/**
 * Levenshtein edit distance between two strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

/**
 * Computes fuzzy account-holder name match score (0..100).
 * Handles initials ("R. K. Sharma" vs "Rajesh Kumar Sharma"), token reordering, and minor spelling/transliteration differences.
 */
export function computeNameMatchScore(verifiedName: string, accountHolderName: string): number {
  const tokensA = normalizePersonName(verifiedName);
  const tokensB = normalizePersonName(accountHolderName);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  // Exact normalized match
  if (tokensA.join(' ') === tokensB.join(' ')) return 100;

  // Token-level best matching (supports initials like "r" matching "rajesh")
  const [shorter, longer] = tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  const used = new Set<number>();
  let totalScore = 0;

  for (const t of shorter) {
    let best = 0;
    let bestIdx = -1;
    for (let i = 0; i < longer.length; i++) {
      if (used.has(i)) continue;
      const candidate = longer[i];
      let sim = 0;
      if (t === candidate) {
        sim = 1;
      } else if (t.length === 1 && candidate.startsWith(t)) {
        sim = 0.85; // Initial match (e.g., R -> Rajesh)
      } else if (candidate.length === 1 && t.startsWith(candidate)) {
        sim = 0.85;
      } else {
        const maxLen = Math.max(t.length, candidate.length);
        const dist = levenshteinDistance(t, candidate);
        sim = Math.max(0, 1 - dist / maxLen);
      }
      if (sim > best) {
        best = sim;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && best > 0.5) {
      used.add(bestIdx);
      totalScore += best;
    }
  }

  // Average over shorter tokens, with slight penalty if longer has many unmatched tokens
  const coverage = totalScore / shorter.length;
  const lengthPenalty = shorter.length === longer.length ? 1 : 0.94;
  return Math.round(Math.min(100, coverage * lengthPenalty * 100));
}

const AGGREGATOR_PREFIXES = [
  'RAZORPAY*',
  'RZP*',
  'PAYU*',
  'BILLDESK*',
  'CASHFREE*',
  'CCAVENUE*',
  'UPI/',
  'ACH/',
  'SI/',
];

/**
 * Strips aggregator/payment-gateway prefixes and normalises merchant names.
 */
export function normalizeMerchantName(rawMerchant: string): string {
  let upper = rawMerchant.trim().toUpperCase();
  for (const prefix of AGGREGATOR_PREFIXES) {
    if (upper.startsWith(prefix)) {
      upper = upper.slice(prefix.length).trim();
    }
  }
  return upper.replace(/[^A-Z0-9\s_&.-]/g, '').replace(/\s+/g, ' ').trim();
}

const HOMOGLYPH_MAP: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  'l': 'I',
  '|': 'I',
  '5': 'S',
  '@': 'A',
  '3': 'E',
  '$': 'S',
};

export function foldHomoglyphs(input: string): string {
  return input
    .split('')
    .map((ch) => HOMOGLYPH_MAP[ch] ?? ch)
    .join('')
    .toUpperCase();
}

/**
 * Detects if a candidate merchant name is a lookalike of a known verified merchant
 * (e.g., "NETFLlX" or "NETFL1X" vs "NETFLIX", "HDFC-L0AN" vs "HDFC LOAN").
 */
export function detectLookalikeMerchant(
  rawMerchant: string,
  verifiedMerchants: string[],
): { isLookalike: boolean; matchedTarget?: string; reason?: string } {
  const norm = normalizeMerchantName(rawMerchant);
  const folded = foldHomoglyphs(rawMerchant.trim());

  for (const target of verifiedMerchants) {
    const targetUpper = target.toUpperCase();
    if (norm === targetUpper && rawMerchant.trim().toUpperCase() === targetUpper) {
      return { isLookalike: false };
    }
    const targetFolded = foldHomoglyphs(targetUpper);
    if (folded === targetFolded && norm !== targetUpper) {
      return {
        isLookalike: true,
        matchedTarget: target,
        reason: `Homoglyph lookalike of verified merchant ${target}`,
      };
    }
    const dist = levenshteinDistance(norm, targetUpper);
    if (dist > 0 && dist <= 2 && Math.max(norm.length, targetUpper.length) >= 5) {
      return {
        isLookalike: true,
        matchedTarget: target,
        reason: `Edit-distance (${dist}) lookalike of verified merchant ${target}`,
      };
    }
  }
  return { isLookalike: false };
}
