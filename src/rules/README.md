# Rules

- `rules.ts`: every check as data (id, severity, confidence, condition over facts, needed data, details to show).
- `cond.ts`: the condition language (`all`, `any`, `not`, `atLeast`) with three-valued logic.
- `engine.ts`: runs rules over a device model; reports missing data as "could not check", never as safe.
- `evidence.ts`: turns model details into the "Details" lines of a finding.

Documentation: [docs/rules.md](../../docs/rules.md). How to add a rule: [CONTRIBUTING.md](../../CONTRIBUTING.md#adding-a-rule).

## Licence

The rule definitions in this folder (`rules.ts`) and their plain-language texts (the `rule.*` entries in `src/i18n/en.ts`) are rules and data authored by The ActionGuard Authors. Besides the project's Apache-2.0 licence, they are available under the **Creative Commons Attribution 4.0 International** licence (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/), so other tools can reuse them with attribution.
