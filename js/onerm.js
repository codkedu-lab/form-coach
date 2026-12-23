/* onerm.js — estimate the most you could lift once, from a set of several reps.
 *
 * Uses the reps-at-each-percentage tables from Nuzzo and colleagues, Sports
 * Medicine 2024 (about 7,000 people), at the points we could confirm, with
 * straight lines in between. Leg presses allow more reps at the same
 * percentage, so they get their own row. Beyond about 15 reps nobody can
 * estimate this well, so longer sets are treated as 15. */
const TABLE = {
  press: [[1, 1], [4, 0.9], [9, 0.8], [14, 0.7]],
  legpress: [[1, 1], [6, 0.9], [13, 0.8], [19, 0.7]],
  other: [[1, 1], [5, 0.9], [10, 0.8], [15, 0.7]],
};
const rowFor = (entry) => TABLE[/leg press/i.test(entry?.name || '') ? 'legpress' : entry?.patternId === 'hpush' ? 'press' : 'other'];

/* The share of your one-rep max you can lift `reps` times. */
export function share(reps, entry) {
  const row = rowFor(entry);
  const r = Math.max(1, Math.min(row[row.length - 1][0], reps));
  for (let i = 1; i < row.length; i++) {
    const [r0, p0] = row[i - 1], [r1, p1] = row[i];
    if (r <= r1) return p0 + (p1 - p0) * (r - r0) / (r1 - r0);
  }
  return row[row.length - 1][1];
}
/* `left` = how many more reps you said you had. */
export const oneRepMax = (kg, reps, left, entry) => (kg && reps ? kg / share(reps + (left ?? 0), entry) : 0);
