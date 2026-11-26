# Contributing

Thank you for helping. This tool is used by people who may be in danger, so changes are reviewed for safety and wording as well as code.

## Setup

- Node.js 22.18 or newer (TypeScript runs directly with Node's type stripping).
- `pnpm install --frozen-lockfile`
- `pnpm run check` runs `typecheck` (tsc), `test` (`node --test "test/**/*.test.ts"`) and `build` (esbuild: the launcher `dist/safetycatch-phone.mjs` plus the CLI bundle `dist/safetycatch-phone-bin-<hash>.mjs`). It must pass before a pull request is merged.
- `pnpm run knip` finds unused files, exports and dependencies (Knip 6 via `pnpm dlx`, with `KNIP_DISABLE_RAW_TRANSFER=1` for low-memory PCs). CI runs it on Linux.
- Run from source: `node src/bin.ts scan --snapshot test/fixtures/snapshots/stalkerware`

No phone or adb is needed for development: every test uses synthetic fixtures and a fake adb.

## Code rules

- TypeScript, ESM, `strict`, `erasableSyntaxOnly` (no `enum`, `namespace` or constructor parameter properties).
- No runtime dependencies without discussion (see README "Dependencies"); never native addons.
- Treat all phone output, snapshot files and indicator files as hostile: cap lengths before parsing, keep regexes linear, validate identifiers with `src/util/validate.ts`.
- Every command sent to a phone must pass `src/adb/policy.ts`. Adding a command means adding it to the allowlist, to `docs/collection.md` (what and why, in plain words) and to the policy tests. Commands that could change the phone or read personal content will not be accepted.
- All user-facing text goes in `src/i18n/en.ts`.

## Adding a rule

1. Decide whether you need a new **fact**. Facts are computed once in `src/model/build.ts` and listed in `src/model/types.ts` (`APP_FACTS` or `DEVICE_FACTS`). A fact is `true`, `false` or `undefined` ("could not tell"); never turn missing data into `false`.
2. Add the rule to `src/rules/rules.ts`: `id`, `scope`, `category`, `severity`, `confidence` (`indicator` only for published-list matches), `when` (a condition over facts using `all` / `any` / `not` / `atLeast`), `needs` (data sources it requires) and `evidence` (details to show).
3. Add four messages to `src/i18n/en.ts`: `rule.<id>.title`, `.what`, `.why`, `.next`. Write for a 12-year-old reader: short sentences, explain any technical word, say what happened, why it matters and what to do next. Never call an app spyware or stalkerware in a heuristic rule. Advice must be survivor-safe: never "remove it now"; mention that changes may be noticed.
4. Add positive and negative cases to `test/rules/rules.test.ts` (the test fails if a rule has no case) and, if it needs new data, a fixture.
5. Document it in `docs/rules.md`.

Rule definitions and their texts are licensed Apache-2.0 **and** CC BY 4.0 so other projects can reuse them; by contributing a rule you agree to both.

## Adding a language

Copy `src/i18n/en.ts` to a new catalog with the same keys. Machine translations must be marked "machine translation, needs native review" at the top of the file until a native speaker reviews them. Safety texts should be reviewed by an advocate who works in that language.

## Fixtures and test data

- Synthetic only. No real people's data, no real snapshots, no real phone serials.
- Use `example.com`, `example.org`, `*.example`, `*.test` and documentation IP ranges (192.0.2.0/24, 198.51.100.0/24). Never add live malicious URLs.
- Package names from Echap's public list are fine (they are inert strings) when a test needs an indicator match.
- Fixture folders reproduce raw adb output byte for byte, including odd line endings; `.gitattributes` keeps git from changing them.

## Updating the shipped indicator copy

```sh
node src/bin.ts update-iocs --output data/echap-indicators.json
```

Review the diff (new and removed package names), update the commit and date in `NOTICE`, and run `pnpm run check`.

## Review checklist

- Does anything new touch the phone? Is it read-only and allowlisted?
- Could any new text frighten, mislead or endanger a survivor?
- Does missing or odd data show as "could not check" rather than "safe"?
- Are new strings in the catalog, and are tests added?
