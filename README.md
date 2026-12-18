# Fastest Nested JSON Flattener to Dotted CSV

[![make.fun · u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![make.fun rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/xiaoxiao87ns/makefun-json-flattener/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![make.fun reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/xiaoxiao87ns/makefun-json-flattener/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

A single-file Node.js program that reads a JSON array of objects, flattens
nested plain objects into dotted columns, and writes RFC 4180 CSV. Among
entries that pass every hidden test, the least CPU time wins, so the
implementation is built for sparse, wide tables.

## Behavior

- Input: the only `/input/<id>.in` file, a JSON array of objects.
  Output: `/output/<id>.out`.
- Nested plain objects flatten recursively with `.` between key segments.
- Arrays are leaves, rendered as compact `JSON.stringify` output.
- `null` and missing values are empty cells; empty nested objects
  contribute no column.
- Numbers and booleans render via `String(v)`.
- Columns are all unique leaf paths, sorted with the default JavaScript
  string sort (UTF-16 code units); the header row comes first and input
  row order is preserved.
- Fields containing a comma, quote, LF, or CR are quoted per RFC 4180
  (internal quotes doubled). Lines end with LF, including a final LF.
- An empty input array produces a single LF; rows with no columns produce
  empty lines.
- If a literal dotted key collides with a nested path in the same row,
  the last occurrence in walk order wins. Keys such as `__proto__` are
  handled as ordinary column names.

## How it stays fast

Nothing is O(rows × columns). One flatten pass records each row as a short
list of `[columnId, pre-quoted cell]` pairs and registers columns in a
null-prototype map. Columns are sorted once, each row's few entries are
sorted by final column rank (insertion sort for short sparse rows, the
built-in sort for dense ones), and rows are emitted with cached comma
runs covering the empty gaps, then joined and written in one
`writeFileSync`. Nesting deeper than the call stack allows switches to an
explicit-stack walk that preserves exact walk order. See
[docs/approach.md](docs/approach.md) for details.

## Layout

- `main.ts` — one-line entry that imports `./main.mjs`.
- `main.mjs` — the whole program (Node 22+, no dependencies).

For local testing, explicit paths override the defaults:

```sh
node main.mjs <infile> <outfile>
```

## Validation

All five kit examples (`ex1-brief`, `ex2-edges`, `ex3-empty`,
`ex4-no-columns`, `p1-practice`) match the reference output byte for
byte. On the practice example (1,008 rows, 912 columns, about 11 leaves
per row), a dense first version ran at a median of about 238 ms per
process locally; the sparse version runs at a median of about 160 ms,
including Node startup (about 85 ms on the same machine).

## License

MIT. See [LICENSE](LICENSE).
