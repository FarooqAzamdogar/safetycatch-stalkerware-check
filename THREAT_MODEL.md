# Threat model

SafetyCatch Phone (`safetycatch-phone`) is used in a setting where the person being harmed may be in danger, and where the person doing harm may control the phone, share the computer, or watch what the survivor does. This document lists what we protect, who we protect it from, where the trust boundaries are, and what is out of scope.

## Assets

1. **The survivor's physical safety.** The most important asset. A tool that tips off an abuser, or gives false reassurance, can cause harm.
2. **Evidence.** The state of the phone at the time of the check (apps, install times, settings), its integrity, and who can see it.
3. **The phone.** It must not be changed: no installs, removals, setting changes or data writes.
4. **Private content on the phone.** Messages, photos, contacts, call history, notifications, browsing. We do not collect it.
5. **The computer running the tool** and the advocate's other cases on it.
6. **The correctness of findings.** False negatives give false reassurance; false positives can lead to unsafe actions (for example removing an app or confronting someone).

## Attackers

### A1. Abuser with physical access to the phone (primary)

Can install stalkerware, grant it Accessibility, device admin, notification access, make it the default SMS app, hide its icon, turn off Play Protect, add a CA certificate, set an always-on VPN or proxy, root the phone, or set up a work profile/device owner.

What we do:
- Check exactly those changes (see docs/rules.md) and show install source and install time so the survivor can connect them to when the phone was out of sight.
- Never suggest immediate removal. Every report starts with safety guidance (removal may alert the abuser; safety plan first; keep evidence; use a safer device; links to official directories). Advice on each finding is phrased so the survivor decides when it is safe to act.
- Never change anything on the phone, so the check itself does not alter evidence or tip anyone off through visible changes. Known residual signal: enabling USB debugging / Developer options is visible on the phone and readable by apps; the docs say so and suggest turning it off after the check where safe.
- Hostile phone data: a monitoring app with elevated rights (or a rooted phone) can feed crafted values into settings or properties. All phone output is treated as untrusted input (see A4).

Not covered: monitoring through shared accounts (Google, iCloud), cloud backups, a second phone, Bluetooth trackers, or a router. Reports say a clean result does not rule these out.

### A2. Abuser with access to the computer, or a shared computer

Could read reports and snapshots, see that a check happened, or swap the `adb` program.

What we do:
- The report warns that it is saved on this computer and that anyone with access may open it; the advocates guide recommends a trusted computer (for example an advocate's work machine) and storing snapshots off shared devices.
- `adb` is only taken from `--adb`, `PATH` (absolute entries only), the SDK folders, or a few named unzip folders; never the current working directory. The path used is printed. Scripts (`.bat`, `.cmd`, `.sh`, `.ps1`) are refused because they would need a shell.
- No telemetry, logs or caches are written outside what the user asks for (`collect --out`, `scan --html`, `update-iocs`).

Not covered: a compromised computer (malware with the user's rights can alter the tool, adb, reports or snapshots). Use a trusted computer.

### A3. A compromised or fake adb / tampered device answering commands

Could try to inject shell commands through crafted output (for example a package name containing `;reboot`) that we later pass back to the phone.

What we do:
- Every device-side command passes a strict read-only allowlist (src/adb/policy.ts): fixed commands, allowlisted settings keys and app-ops, and a character allowlist per argument (no spaces, quotes, `;`, `|`, `$`, backticks, redirects). Commands that fail the check are refused before adb starts.
- The only data-derived arguments are APK paths for `--deep` hashing; they must be validated paths under `/data/app/` ending in `.apk`, with no `..`.
- The computer side uses `execFile` with an argument array (no shell), timeouts and output caps.

### A4. Hostile content in phone output, snapshots or indicator files

Crafted values could try to: crash parsers, cause ReDoS, inject terminal escape sequences, inject HTML/script into reports, inject fake lines into our settings file, escape the snapshot folder, or pollute prototypes.

What we do:
- Inputs are length-capped before parsing; regexes are linear (no nested unbounded quantifiers on overlapping classes); truncation is recorded and reported as "partly checked".
- Terminal output strips control characters and Unicode bidi overrides; HTML is fully escaped, has a CSP of `default-src 'none'`, no scripts and only links from our own verified list.
- Settings values are escaped when written (`\n` → `\\n`) so a value cannot add a fake line; component lists are parsed leniently so junk after a valid component cannot hide it.
- Snapshot reading only opens known file names inside the folder and refuses symlinks and special files; JSON manifests and indicator files are schema-checked with size caps.
- The YAML reader is a strict subset (no anchors/aliases/tags, no `__proto__`), with byte, depth and node limits.

### A5. Network attacker or compromised upstream during `update-iocs`

Could serve a truncated, oversized or poisoned indicator file.

What we do:
- HTTPS only, two fixed hosts, `redirect: 'error'`, timeouts and size caps.
- The file must parse and must contain at least 50 apps and 100 package names before it replaces the stored copy (written atomically). Upstream SHA-256 values and the commit id are recorded for verification.
- A pinned, reviewed copy ships with the tool, and scans say which copy (and its date) was used.

Residual risk: a malicious upstream commit could remove entries (false negatives) or add common package names (false positives). Indicator matches name the matched app family so a reviewer can sanity-check them; system apps matching an indicator are reported as "high, possible name clash" rather than "critical".

## Trust boundaries

```
 [Phone] --USB/adb--> [adb on computer] --execFile--> [safetycatch-phone] --> [snapshot folder / report]
                                                         ^
                       [GitHub (Echap)] --HTTPS-- (update-iocs only)
```

Everything that crosses into `safetycatch-phone` (adb output, snapshot files, indicator files, environment, command-line arguments) is untrusted.

## Evidence handling

- `collect` writes raw outputs exactly as received, plus `manifest.json` (tool version, times, commands, exit codes, byte counts, SHA-256 per file) and `SHA256SUMS` (verifiable with `sha256sum -c`).
- `scan --snapshot` re-hashes the files and reports "verified", "modified" (with the list of changed files) or "no manifest".
- `collect` refuses to write into a folder that already has files, so evidence from different checks is never mixed.
- The phone's own clock and the computer's clock are both recorded; ages are computed from the phone's clock when available.
- If the phone disconnects mid-way, what was read is kept and the manifest says the collection stopped early.
- Snapshots contain the phone's serial number and the list of apps. They contain no messages, photos, contacts or call history.
- Limits: this is not a forensic acquisition (no write-blocking, no full filesystem image, no chain-of-custody signature). For legal cases, consult an expert; the snapshot can help them decide what to collect.

## Out of scope

- Mercenary spyware (Pegasus/Predator class). Public indicators are not enough; see MVT and expert help.
- iOS devices.
- Removal or remediation of anything.
- Rooted acquisition, APK extraction and reverse engineering.
- Protecting a computer that is already compromised.
