# Architecture

```
 launcher.ts ── turns on Node's compile cache, then imports bin.ts (built: dist/safetycatch-phone.mjs)
   │
 bin.ts ── wires real I/O (execFile, fs, fetch, clock) into CliIO
   │
 cli.ts ── parses arguments (util.parseArgs), dispatches commands
   │
   ├─ commands/doctor.ts     find adb → adb version → adb devices -l → getprop
   ├─ commands/collect.ts    → collect/collector.ts → snapshot folder
   ├─ commands/scan.ts       snapshot (folder or live collect) → analyse() → report
   └─ commands/update-iocs.ts → iocs/update.ts → data dir
```

## Pipeline

1. **Collect** (`src/collect/`): a declarative list of read-only steps (`steps.ts`). The collector runs each through `adbShell` (`src/adb/client.ts`), which checks the read-only allowlist (`src/adb/policy.ts`) and calls `execFile` with an argument array, a timeout and an output cap (`src/adb/exec.ts`). Outputs go into an in-memory `Snapshot` and, for `collect`, into a folder with `manifest.json` and `SHA256SUMS` (`src/snapshot/snapshot.ts`).
2. **Parse** (`src/parsers/`): one forgiving, line-based parser per output. Each caps its input, validates identifiers and reports `ok` / `denied` / `unsupported` / `error` / truncation, so the next stage can tell "nothing found" from "could not check".
3. **Model** (`src/model/build.ts`): merges all parsed outputs into a version-independent `DeviceModel`: device info, data-source states, one `AppModel` per package with **facts** (`nonStore`, `accessibility`, `smsRole`, `noLauncherIcon`, ...) and device facts (`playProtectOff`, `userCaCerts`, ...). Facts are `true`, `false` or `undefined`. This is the only place that knows about Android version differences (for example roles from `dumpsys role` on Android 10+, from settings before).
4. **Rules** (`src/rules/`): rules are data (`rules.ts`). Conditions use a tiny language (`all`, `any`, `not`, `atLeast`) evaluated with three-valued logic (`cond.ts`). The engine (`engine.ts`) reports a rule as "could not check" when a needed data source is missing, and "partly checked" when a fact is undecidable for some app.
5. **Report** (`src/report/`): `report.ts` builds one structured `Report` (safety section, summary, apps grouped with their reasons, device findings, good signs, not-checked list, after-the-check advice, data sources, limitations). `terminal.ts`, `html.ts` (`renderHtml`, `renderJson`) only render it.
6. **Indicators** (`src/iocs/`): `yaml-subset.ts` (strict YAML reader), `echap.ts` (Echap → normalised set), `indicators.ts` (validation and fast lookups), `store.ts` (choose pinned vs downloaded copy), `update.ts` (network download).

## Design choices

- **Injected I/O.** Everything that touches the outside world goes through `CliIO` (`src/commands/context.ts`): exec, fetch, clock, file checks, stdout/stderr. Tests run the whole CLI offline with a fake adb.
- **No runtime dependencies.** Node built-ins only; the build bundles the CLI into one ESM file (`dist/safetycatch-phone-bin-<hash>.mjs`) behind a 244-byte launcher (`dist/safetycatch-phone.mjs`). The launcher calls `module.enableCompileCache()` before the bundle is loaded, because a module that is already compiled cannot use the cache; if the cache is unavailable the CLI starts without it.
- **Data next to code, not inside it.** `src/paths.ts` and the CLI bundle are both one folder below the package root, so `../data/echap-indicators.json` works from source and from the bundle.
- **One message catalog.** `src/i18n/en.ts`; links in `src/i18n/links.ts`, each verified.
- **Fail safe.** Missing, denied, malformed or truncated data never produces a "safe" result; it produces a "could not check" line.
