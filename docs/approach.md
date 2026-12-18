# Approach

## Problem shape

The practice input has 1,008 rows and 912 distinct leaf paths, but only
about 11 leaves per row. A dense implementation that materializes a
full-width field array per row (or probes a per-row map once per column)
does roughly 900,000 units of work to emit about 11,000 real cells. The
scoring is least CPU time among correct entries, so the design goal is to
make every step proportional to the number of leaves, not to
rows × columns.

## Design

1. **Parse once** with `JSON.parse` on the whole input file. A hand-written
   parser in JavaScript would not beat the native one and would risk
   subtle mismatches on escapes and number formatting.
2. **One flatten pass.** Each row becomes a short array of
   `[columnId, cellText]` pairs in walk order. Cell text is fully rendered
   (and CSV-quoted if needed) during this pass, so emission never revisits
   values. Column paths register in a null-prototype object mapping path
   to a small integer id, which keeps names like `__proto__` and
   `constructor` safe and avoids retaining a path string per entry.
   The walk carries the prefix with its trailing dot, so empty-string
   keys produce exact paths. Past depth 400 the walk switches to an
   explicit stack of key-list frames, preserving walk order for
   arbitrarily deep nesting.
3. **Sort columns once.** Column ids are ordered by name using string
   `<` comparison, which is the same UTF-16 code-unit order as the
   default `Array.prototype.sort` for strings, and each id gets its final
   rank.
4. **Emit sparsely.** Each row's entries have their ids rewritten to ranks
   in place, then are sorted by rank: insertion sort for short rows (it
   beats `Array.sort` call overhead at ~11 entries and is stable, so a
   duplicate column keeps walk order and the last occurrence wins), the
   built-in sort for dense rows over 48 entries. The row is written as
   cached comma runs plus cell texts pushed into one parts array; empty
   cells emit nothing because the surrounding comma gaps already produce
   them. The comma-run cache is capped at 2,048 so a huge column count
   cannot make it quadratic. One `join('')` and one `writeFileSync`
   finish the run.

## Correctness notes

- Duplicate flattened columns within a row: entries stay in walk order
  through the stable sort, and emission skips any entry that a later
  entry for the same column overrides — including when the winner is an
  empty cell.
- Arrays are leaves even when empty (`[]`); empty nested objects add no
  column; `null` claims its column with an empty cell.
- Header names go through the same RFC 4180 quoting as cells.
- Empty input yields one LF (the empty header line); a table with rows
  but no columns yields one empty line per row plus the header line.

## Measured locally

Practice example, whole process including Node startup, median of 15
runs on the build machine: dense v1 about 238 ms, sparse version about
160 ms (Node startup alone about 85 ms there). All five kit examples
match their reference outputs byte for byte.
