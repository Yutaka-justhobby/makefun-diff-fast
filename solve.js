// solve.js — a drop-in for makefun-diff 1.0.0: run(input) returns the reference's own patch of the
// case's { old, new } texts, as one string. The rule it reproduces, stated once here:
//
// Lines. A text is cut after every "\n" (the only separator; a "\r" is part of its line), and a last
// line with no "\n" is a line too. Two lines are equal only as identical code units, the newline or
// its absence included. The empty text has no lines.
//
// Edit script. The longest common prefix of the lines is kept, then the longest common suffix of
// what is left. Between them, Myers's greedy search runs from the first lines: for d = 0, 1, 2, ...
// edits and each diagonal k = x - y (x old lines and y new lines consumed), the furthest point a
// path of d edits reaches on k comes from the furthest (d-1)-point on diagonal k - 1 stepped over
// one old line (a deletion) or the furthest (d-1)-point on diagonal k + 1 stepped over one new line
// (an insertion); the candidate reaching further into the old text wins, and the deletion when both
// reach the same point. A step past either text's end is no candidate, no edge diagonal is pruned,
// and from the stepped-to point the path follows every line equal in both texts as far as it goes.
// The first path to reach both ends is the script.
//
// Patch. A header "makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I", then per hunk a line
// "@ os ol ns nl" and one line per covered line, prefixed "=" kept, "-" deleted, "+" inserted; each
// run of changes lists its deletions before its insertions; a hunk shows up to 3 kept lines around
// its runs, and runs at most 6 kept lines apart share one. A line ending its text without a newline
// is written with one and followed by a "%" line. Identical texts are the header alone.

/** Kept lines a hunk shows before and after each run of changes. */
const CONTEXT = 3;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    if (nl === -1) break;
    lines.push(text.slice(start, nl + 1));
    start = nl + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

/** Every distinct line of both texts numbered, so the search compares integers, not strings. */
function internAll(oldLines, newLines) {
  const table = new Map();
  const pack = (lines) => {
    const ids = new Array(lines.length);
    for (let i = 0; i < lines.length; i++) {
      let id = table.get(lines[i]);
      if (id === undefined) {
        id = table.size;
        table.set(lines[i], id);
      }
      ids[i] = id;
    }
    return ids;
  };
  return [pack(oldLines), pack(newLines)];
}

/**
 * The segments of the edit script between the trimmed prefix and suffix: a list of
 * { keep } and { dels, ins } in order. aIds[bLo..] — the middle of the old ids is
 * aIds[aLo, aHi), of the new ids bIds[bLo, bHi).
 */
function middleSegments(aIds, bIds, aLo, aHi, bLo, bHi) {
  const n = aHi - aLo;
  const m = bHi - bLo;
  if (n === 0) return m === 0 ? [] : [{ dels: 0, ins: m }];
  if (m === 0) return [{ dels: n, ins: 0 }];

  // rows[d] holds, per diagonal k of that d (index k + d), the furthest x a path of d edits
  // reaches there, or -1 where no path of d edits reaches. Every row is kept: the winning
  // path is walked back through them at the end.
  const rows = [];
  let foundD = -1;
  let foundK = 0;
  for (let d = 0; d <= n + m && foundD < 0; d++) {
    const row = new Array(2 * d + 1).fill(-1);
    if (d === 0) {
      let x = 0;
      while (x < n && x < m && aIds[aLo + x] === bIds[bLo + x]) x++;
      row[0] = x;
      if (x === n && x === m) {
        foundD = 0;
        foundK = 0;
      }
    } else {
      const prev = rows[d - 1];
      for (let k = -d; k <= d; k += 2) {
        const j = k + d;
        // The two (d-1)-points this diagonal steps from: k - 1 by a deletion, k + 1 by an insertion.
        const remX = j >= 2 ? prev[j - 2] : -1;
        const addX = j <= 2 * d - 2 ? prev[j] : -1;
        const canDel = remX >= 0 && remX < n;
        const canIns = addX >= 0 && addX - (k + 1) < m;
        if (!canDel && !canIns) continue;
        // The deletion's step lands on remX + 1, the insertion's on addX; the deletion lands
        // at least as far into the old text exactly when remX >= addX - 1.
        const byDel = canDel ? remX : -2;
        const byIns = canIns ? addX - 1 : -2;
        let x = byDel >= byIns ? remX + 1 : addX;
        let y = x - k;
        while (x < n && y < m && aIds[aLo + x] === bIds[bLo + y]) {
          x++;
          y++;
        }
        row[j] = x;
        if (x === n && y === m) {
          foundD = d;
          foundK = k;
          break;
        }
      }
    }
    rows.push(row);
  }

  // Walk the winning path back: at each (d, k) the same comparison that chose the step forward
  // names it again, and the row difference across the step is the snake that followed it.
  const steps = [];
  let k = foundK;
  for (let d = foundD; d >= 1; d--) {
    const prev = rows[d - 1];
    const x = rows[d][k + d];
    const remX = k > -d ? prev[k - 1 + (d - 1)] : -1;
    const addX = k < d ? prev[k + 1 + (d - 1)] : -1;
    const canDel = remX >= 0 && remX < n;
    const canIns = addX >= 0 && addX - (k + 1) < m;
    const byDel = canDel ? remX : -2;
    const byIns = canIns ? addX - 1 : -2;
    const del = byDel >= byIns;
    steps.push({ del, snake: x - (del ? remX + 1 : addX) });
    k = del ? k - 1 : k + 1;
  }

  // Forward again: the d = 0 snake, then each edit and the snake after it; edits between two
  // positive snakes are one change segment however they interleave.
  const segments = [];
  let dels = 0;
  let ins = 0;
  const flushChange = () => {
    if (dels + ins > 0) segments.push({ dels, ins });
    dels = 0;
    ins = 0;
  };
  if (rows[0][0] > 0) segments.push({ keep: rows[0][0] });
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].del) dels++;
    else ins++;
    if (steps[i].snake > 0) {
      flushChange();
      segments.push({ keep: steps[i].snake });
    }
  }
  flushChange();
  return segments;
}

/** The patch of the two texts, from their lines and the whole script's segments. */
function buildPatch(oldLines, newLines, segments) {
  const n = oldLines.length;
  const m = newLines.length;
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const s of segments) {
    if (s.keep !== undefined) {
      o += s.keep;
      p += s.keep;
      continue;
    }
    changes.push({ o, p, dels: s.dels, ins: s.ins });
    o += s.dels;
    p += s.ins;
    deleted += s.dels;
    inserted += s.ins;
  }

  // Runs at most 2 * CONTEXT kept lines apart share a hunk.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h === undefined ? undefined : h[h.length - 1];
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const parts = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  const emit = (op, line) => {
    parts.push(line.endsWith('\n') ? op + line : `${op}${line}\n%\n`);
  };
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    parts.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      while (at < c.o) emit('=', oldLines[at++]);
      for (let i = 0; i < c.dels; i++) emit('-', oldLines[c.o + i]);
      for (let i = 0; i < c.ins; i++) emit('+', newLines[c.p + i]);
      at = c.o + c.dels;
    }
    while (at < oldEnd) emit('=', oldLines[at++]);
  }
  return parts.join('');
}

/** makefun-diff 1.0.0's answer for one case's input { old, new }. */
export function run(input) {
  const oldLines = splitLines(input.old);
  const newLines = splitLines(input.new);
  const [aIds, bIds] = internAll(oldLines, newLines);
  const n = aIds.length;
  const m = bIds.length;

  // The common prefix, then the common suffix of the lines left.
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;

  const segments = [];
  if (prefix > 0) segments.push({ keep: prefix });
  segments.push(...middleSegments(aIds, bIds, prefix, n - suffix, prefix, m - suffix));
  if (suffix > 0) segments.push({ keep: suffix });
  return buildPatch(oldLines, newLines, segments);
}
