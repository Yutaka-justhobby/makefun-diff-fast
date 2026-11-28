# Diff two texts faster

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Yutaka-justhobby/makefun-diff-fast/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Yutaka-justhobby/makefun-diff-fast/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0, built for make.fun's ["Diff two texts faster"](https://make.fun/bounty/diff-speed-01-run-20261126) bounty ($100 in USDC).

## What it does

`solve.js` exports `run(input)`, which returns makefun-diff 1.0.0's own patch of the case's `{ old, new }` texts as one string — byte for byte the reference's answer, produced by a leaner engine:

- Lines are cut after every `\n` only (a `\r` belongs to its line; a last line without `\n` is still a line), interned to integer ids, and compared as integers from then on.
- The common prefix and suffix are trimmed, then Myers's greedy search runs over the middle with the reference's exact rule: furthest-reaching path per diagonal, deletion preferred when a deletion and an insertion reach the same point, no edge-diagonal pruning, snakes followed fully. The search keeps its furthest-reaching rows in typed arrays and walks the winning path back from them, so no per-step path objects are built.
- The patch (header, hunks with up to 3 context lines, deletions before insertions in each run, `%` after a line that ends its text without a newline) is assembled in one parts array and joined once.

`main.ts` is the driver the harness runs: it reads every case from `/input/cases.json`, answers each with `run`, and writes `/output/answers.json`.

## Run it

```sh
MAKEFUN_INPUT_DIR=in MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22, no dependencies.

## Referral

Made with make.fun — referral code `rah12zz7`.
