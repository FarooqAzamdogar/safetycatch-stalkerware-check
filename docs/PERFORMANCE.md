# Performance and size

Measured on 2026-11-26 on the development laptop: Intel Core i5-8365U, Windows 11
(build 26300, Smart App Control on), Node 24.14.0, pnpm 11.29.0, esbuild 0.28.2.
Another build job was running on the same PC during the "after" measurements, so
absolute times drift by 20-50 ms between runs; the paired comparisons below alternate
the two variants run by run to cancel that drift.

## Size

| | Before | After |
|---|---|---|
| `dist/` | 216,694 B (`safetycatch-phone.mjs`) | 216,938 B (244 B launcher + the same 216,694 B CLI bundle) |
| `data/echap-indicators.json` | 434,006 B | unchanged |
| Tests (`node --test`) | 188 | 188 |

The CLI bundle is byte-for-byte the same code as before; only the launcher is new.

## Start-up

`safetycatch-phone --help` and a fixture scan
(`safetycatch-phone scan --snapshot test/fixtures/snapshots/stalkerware --no-color`), wall time of
the whole process, median, after two warm-up runs.

Before (quiet machine, 20 runs each): bare `node -e 0` 62.2 ms, `--help` 94.2 ms,
fixture scan 138.6 ms.

After, paired with the previous single-file bundle (30 pairs, busy machine):

| | Before (single bundle) | After (launcher + compile cache) | Median paired saving |
|---|---|---|---|
| `--help` | 77.3 ms | 75.4 ms | 1.8 ms |
| fixture scan | 193.9 ms | 181.4 ms | 13.7 ms |

Same build with the cache allowed or disabled (`NODE_DISABLE_COMPILE_CACHE=1`):

| | Cache off | Cache on | Median paired saving |
|---|---|---|---|
| `--help` (30 pairs) | 87.1 ms | 82.9 ms | 3.2 ms |
| `--help` (40 pairs) | 98.1 ms | 93.1 ms | 4.1 ms |
| fixture scan (30 pairs) | 163.9 ms | 154.6 ms | 3.0 ms |
| fixture scan (40 pairs) | 187.3 ms | 180.5 ms | 6.4 ms |
| bare `node -e 0` (control) | 93.4 ms | 85.8 ms | -0.5 ms |

So the compile cache saves about 2-4 ms per `--help` and 3-14 ms per scan (roughly 2-7%).
The gain is small because the CLI bundle is only 212 KiB and V8 compiles functions
lazily; most of the remaining time is starting Node itself (60-90 ms on this PC) and
reading the 434 KB indicator file. The cache is 2 files, about 121 KiB, in Node's cache
folder in the temp folder (compiled code only, no phone data).

## Reproduce

```sh
pnpm run build
node dist/safetycatch-phone.mjs --help    # the first run fills the cache
```

Then time repeated runs with and without `NODE_DISABLE_COMPILE_CACHE=1`, alternating the
two, for example with a small Node script that uses `child_process.spawnSync` and
`process.hrtime.bigint()`.
