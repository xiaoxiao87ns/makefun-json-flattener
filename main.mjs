// Fastest Nested JSON Flattener to Dotted CSV
// Reads the single /input/<id>.in file (a JSON array of objects), flattens
// nested plain objects into dotted columns, and writes /output/<id>.out
// as RFC 4180 CSV with LF line endings.
// Local testing: node main.mjs <infile> <outfile>
//
// Sparse strategy: tables can be wide with only a few leaves per row, so
// nothing here is O(rows * columns). One flatten pass records each row as
// a short list of [columnId, pre-quoted cell] pairs; columns are then
// sorted once, each row's pairs are sorted by final column rank, and the
// row is emitted with cached comma runs covering the empty gaps.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

let inPath = process.argv[2];
let outPath = process.argv[3];
if (!inPath) {
  const name = readdirSync('/input').find((n) => n.endsWith('.in'));
  inPath = '/input/' + name;
  outPath = '/output/' + name.slice(0, -3) + '.out';
}

const rows = JSON.parse(readFileSync(inPath, 'utf8'));

const NEEDS_QUOTE = /[",\n\r]/;
function quote(s) {
  return NEEDS_QUOTE.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// Null-prototype map: paths like "__proto__" or "constructor" are plain
// keys here, never prototype lookups.
const columnId = Object.create(null);
const columnNames = [];
const flatRows = new Array(rows.length);

// Walk one object, appending [columnId, cellText] for every leaf.
// `prefix` carries the trailing dot, so empty-string keys stay exact.
// Arrays are leaves (compact JSON); empty nested objects add nothing;
// null is an empty cell that still claims its column. Entries stay in
// walk order, which later lets a duplicate column keep its last value.
function walk(obj, prefix, entries, depth) {
  if (depth > 400) return walkDeep(obj, prefix, entries);
  for (const key in obj) {
    const v = obj[key];
    const path = prefix + key;
    if (v !== null && typeof v === 'object') {
      if (Array.isArray(v)) entries.push([idOf(path), quote(JSON.stringify(v))]);
      else walk(v, path + '.', entries, depth + 1);
    } else if (v === null) {
      entries.push([idOf(path), '']);
    } else if (typeof v === 'string') {
      entries.push([idOf(path), quote(v)]);
    } else {
      entries.push([idOf(path), String(v)]);
    }
  }
}

// Same walk with an explicit stack, for nesting deeper than the call
// stack allows. Frames carry their key list and cursor so leaves are
// still emitted in exact walk order.
function walkDeep(root, rootPrefix, entries) {
  const stack = [[root, rootPrefix, Object.keys(root), 0]];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    const keys = frame[2];
    if (frame[3] >= keys.length) {
      stack.pop();
      continue;
    }
    const key = keys[frame[3]++];
    const v = frame[0][key];
    const path = frame[1] + key;
    if (v !== null && typeof v === 'object') {
      if (Array.isArray(v)) entries.push([idOf(path), quote(JSON.stringify(v))]);
      else stack.push([v, path + '.', Object.keys(v), 0]);
    } else if (v === null) {
      entries.push([idOf(path), '']);
    } else if (typeof v === 'string') {
      entries.push([idOf(path), quote(v)]);
    } else {
      entries.push([idOf(path), String(v)]);
    }
  }
}

function idOf(path) {
  let id = columnId[path];
  if (id === undefined) {
    id = columnNames.length;
    columnId[path] = id;
    columnNames.push(path);
  }
  return id;
}

for (let i = 0; i < rows.length; i++) {
  const entries = [];
  walk(rows[i], '', entries, 0);
  flatRows[i] = entries;
}

// Final column order: default JS string sort (UTF-16 code units).
const order = columnNames.map((_, id) => id);
order.sort((a, b) => (columnNames[a] < columnNames[b] ? -1 : 1));
const rank = new Int32Array(columnNames.length);
for (let r = 0; r < order.length; r++) rank[order[r]] = r;
const columnCount = order.length;

// Cached comma runs: commas[n] is n commas. The cache is capped so a
// huge column count cannot make it quadratic; longer runs use repeat.
const commaCacheLimit = Math.min(columnCount, 2048);
const commas = new Array(commaCacheLimit + 1);
commas[0] = '';
for (let n = 1; n <= commaCacheLimit; n++) commas[n] = commas[n - 1] + ',';
function commaRun(n) {
  return n <= commaCacheLimit ? commas[n] : ','.repeat(n);
}

const parts = [];
for (let r = 0; r < columnCount; r++) {
  if (r > 0) parts.push(',');
  parts.push(quote(columnNames[order[r]]));
}
parts.push('\n');

for (let i = 0; i < flatRows.length; i++) {
  const entries = flatRows[i];
  if (columnCount === 0) {
    parts.push('\n');
    continue;
  }
  // Resolve column ids to final ranks in place, then sort the row's few
  // entries by rank. Insertion sort beats Array.sort call overhead on
  // short sparse rows and is stable, so duplicates keep walk order;
  // dense rows fall back to the built-in sort.
  for (let e = 0; e < entries.length; e++) entries[e][0] = rank[entries[e][0]];
  if (entries.length > 48) {
    entries.sort((a, b) => a[0] - b[0]);
  } else {
    for (let a = 1; a < entries.length; a++) {
      const cur = entries[a];
      const cr = cur[0];
      let b = a - 1;
      while (b >= 0 && entries[b][0] > cr) {
        entries[b + 1] = entries[b];
        b--;
      }
      entries[b + 1] = cur;
    }
  }
  let nextField = 0; // first field not yet covered by output
  let emitted = false;
  for (let e = 0; e < entries.length; e++) {
    const idx = entries[e][0];
    // A later entry for the same column overrides this one (last wins).
    if (e + 1 < entries.length && entries[e + 1][0] === idx) continue;
    const cell = entries[e][1];
    // Empty cells need no output of their own; the comma gaps around
    // neighbouring values (or the trailing run) already produce them.
    if (cell === '') continue;
    parts.push(commaRun(idx - nextField + (emitted ? 1 : 0)), cell);
    nextField = idx + 1;
    emitted = true;
  }
  parts.push(commaRun(emitted ? columnCount - nextField : columnCount - 1), '\n');
}

const text = parts.join('');
try {
  writeFileSync(outPath, text);
} catch (err) {
  if (err.code !== 'ENOENT' || process.argv[3]) throw err;
  mkdirSync('/output', { recursive: true });
  writeFileSync(outPath, text);
}
