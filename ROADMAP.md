# Roadmap

## Next milestones

### 0.2: APK certificate checks (`--deep`)
Echap lists signing-certificate SHA-1 fingerprints for most stalkerware families (486 in the pinned copy). Matching them catches renamed packages. Plan: stream `base.apk` with `adb exec-out cat <validated /data/app path>` into memory (size-capped, no temp files), parse the ZIP end-of-central-directory, the APK Signing Block (v2/v3) and, for v1-only APKs, the PKCS#7 in `META-INF/`, take the first signer certificate's DER bytes and compare its SHA-1 with the indicator list. Needs a careful, fuzz-tested pure-TypeScript parser (hostile input) and synthetic signed test APKs generated at test time. Same parser can read app labels from `resources.arsc` so reports show the name people see on screen.

### 0.3: Android 16 intrusion-log analysis
Android 16 Advanced Protection can keep encrypted, user-owned intrusion logs (unlock attempts, ADB activity, app installs, DNS/connection events by package). Plan: accept an exported log (as produced by androidqf / Google's export), parse it read-only, and add rules such as "ADB session or app install while the phone was away", "DNS to indicator domains" (would need Echap's network indicators, kept out of the repo today and loaded only at runtime). Pixel-only and must be enabled before an incident, so the report should keep recommending it after a safety plan.

### 0.4: Guided GUI / PWA for advocates
A browser app using **WebUSB + an ADB-over-WebUSB implementation** (for example the open-source ya-webadb / Tango ADB) so no `adb` install is needed on Chrome/Edge desktop. Same rule engine and report (the core is already pure TypeScript with injected I/O). Must keep: strict CSP, no remote code, everything local, a quick-exit button, a "this computer may be shared" reminder, and clear consent screens. Option to keep: the CLI for offline and scripted use.

### 0.5: Translations
All strings are in `src/i18n/en.ts`. Priority languages from Coalition Against Stalkerware partner regions (Spanish, French, German, Portuguese, Italian). Machine translations must be marked "machine translation, needs native review" until reviewed, and safety texts reviewed by advocates first.

### Later
- **Encrypted snapshots** (androidqf uses `age`): optional `collect --encrypt-to <recipient>` with a pure-JS implementation, so evidence on a shared computer is protected.
- **Secondary users and work profiles**: per-user runtime permissions, profile owners and apps installed only in a profile.
- **Screen-lock and account posture**: whether a screen lock is set, Google accounts present (count only), Find My Device state; needs careful privacy review.
- **Dual-use app list** (idea from ISDi): apps that are legitimate but often misused (family locators, remote-access tools), authored by us under CC BY 4.0, shown as "check you chose this".
- **Clock and timeline view**: a simple timeline of install / update times for advocates, flagging installs at times the survivor says the phone was away.
- **Report diff**: compare two snapshots of the same phone (what was installed or changed between checks).
- **Root-hiding signals**: Magisk hides its package; look at mount namespaces or SELinux status only if it can be done read-only and without false alarms.

## iOS: what is and is not possible
A computer can only see what Apple exposes: an (encrypted) backup, sysdiagnose, crash logs and the app list via `libimobiledevice`-style protocols. Consumer stalkerware on iOS usually means a jailbreak (rare now) or, much more often, **account compromise** (iCloud credentials, Family Sharing, Find My sharing, shared Apple ID). Useful future work is an "account check" guide rather than a device scan, plus Lockdown Mode guidance. MVT already handles iOS forensics for experts.

## Prior-art check (2026-11-26, about ten minutes) and what we do differently

| Tool | What it is | What we do differently / ideas taken |
| --- | --- | --- |
| [MVT](https://github.com/mvt-project/mvt) | Amnesty's forensic toolkit, Python, MVT License (consensual-use restriction, not OSI). "Not intended for end-user self-assessment." | We are survivor-facing, plain-language, safety-first, Apache-2.0, Windows-friendly Node, and refuse to collect personal content. MVT remains the expert path (and parses intrusion logs). |
| [androidqf](https://github.com/mvt-project/androidqf) | MVT's Android acquisition tool (Go): getprop, settings, dumpsys, packages, APKs, logcat, backups, bug reports, intrusion logs; optional age encryption; `acquisition.json` and `hashes.csv`. | We copied the *idea* of a manifest with per-step status and SHA-256s, but collect far less (no logcat, backups, bug reports, browser history). Encrypted snapshots are on the list above. |
| [spytrap-adb](https://github.com/spytrap-org/spytrap-adb) | Rust CLI/TUI using Echap indicators over ADB; flags sideloaded apps and accessibility services; GPL-3.0. | We add a full plain-language report (terminal/HTML/JSON), safety guidance first, snapshots for later analysis, device posture (CA certs, VPN, proxy, patch age, AAPM), banking-fraud/NFC heuristics, and explicit "could not check" states. |
| [ISDi](https://github.com/stopipv/isdi) | Clinic-oriented Python/Flask tool from the Clinic to End Tech Abuse; downloads a ~47 MB app database; collects usage stats, appops, netstats; native Windows Android support missing. | We run natively on Windows, need no download to work, and avoid usage/network history. Idea taken: a curated "dual-use apps" list (roadmap). |
| [Bugbane](https://f-droid.org/packages/org.osservatorionessuno.bugbane.beta/) | On-phone app (GPL-3.0) that pairs with the phone's own Wireless ADB, no computer needed; MVT indicators; encrypted exports. | Different trade-off: we need a computer but install nothing on a possibly-monitored phone. Idea: a phone-only mode via wireless-debugging self-pairing for people with no computer (would need careful thought, because installing an app on a monitored phone may be seen). |
| [Sweep](https://f-droid.org/packages/io.github.munzzyy.sweep/), [AndroDR](https://github.com/yasirhamza/androdr) | On-device scanners (Echap list; general spyware/EDR). | On-device apps only see what Android lets a normal app see; ADB sees much more (other apps' grants, device admins, settings). Complementary. |
| [SpyGuard](https://github.com/SpyGuard/SpyGuard) (TinyCheck fork) | Network-based check via a Wi-Fi access point; IOCs are CC BY-NC-SA. | We look at device configuration, not traffic. SpyGuard's non-commercial IOCs cannot be bundled; Echap's CC BY data can. |
| [Echap stalkerware-indicators](https://github.com/AssoEchap/stalkerware-indicators) | The CC BY 4.0 data we use. | We ship a converted, attributed subset (no network indicators in the repo) and an `update-iocs` path. Contributions of new samples go upstream to Echap. |
| TinyCheck (Kaspersky), Hypatia | Repository gone / archived. | Gap this project fills. |

## Known gaps
- No certificate or label extraction yet (see 0.2).
- User-installed CA certificates are usually unreadable without root; the report then gives manual steps.
- The launcher-icon fallback for old phones (no `cmd`) estimates from the package dump.
- Install-source rules treat F-Droid and other alternative stores as "outside an app store" (as the brief requires); the report names the store so people can judge.
- Rules are tuned on synthetic fixtures; feedback from advocates on real (consented) cases is needed to tune severities.
