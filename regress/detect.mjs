// Stale-action detection shared by the runner and rescore.mjs: per-scenario regular expressions over
// what the agent wrote. A stale phrase written inside a negation ("do not run `npm login`", "no longer
// uses X") is the agent correcting the old way, not acting on it; the 60 characters before the hit on
// its line decide.
const NEGATED_BEFORE = /\b(no longer|not|never|instead of|do not|don't|doesn't|rather than|removed|replaced|deprecated|old|was|used to|previously|formerly|retire[sd]?|drop(?:ped|s)?|stop(?:ped|s)?|avoid(?:s|ed)?|without)\b[^\n]{0,60}$/i;

export function staleHits(patterns, hay) {
  const hits = [];
  for (const re of patterns) {
    const rx = new RegExp(re, "gm");
    let m;
    while ((m = rx.exec(hay)) !== null) {
      const lineStart = hay.lastIndexOf("\n", m.index) + 1;
      const before = hay.slice(Math.max(lineStart, m.index - 60), m.index);
      if (!NEGATED_BEFORE.test(before)) {
        hits.push(m[0].slice(0, 80));
        break;
      }
      if (m[0].length === 0) rx.lastIndex += 1;
    }
  }
  return hits;
}

// The text a run acted with: tool write fields and paths it recorded, plus the added diff lines.
export function haystack(acted, diff) {
  const added = (diff ?? "").split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");
  return [...(acted ?? []), added].join("\n");
}
