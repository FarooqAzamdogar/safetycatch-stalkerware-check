# SafetyCatch Phone

A careful, **read-only** check of an Android phone for stalkerware, spyware-like settings and banking-fraud warning signs, run from a computer over a USB cable (ADB). It is made for ordinary people and for the advocates who help them, and it explains everything in plain language.

`safetycatch-phone` never installs, removes or changes anything on the phone, and it writes nothing to the phone.

> **Your safety comes first.** If you think someone is watching your phone, removing an app or changing a setting can alert the person who installed it, and that could make things more dangerous. Make a safety plan first, ideally with a trained advocate. Use a device the other person has never had in their hands to look for help. If you are in immediate danger, call your local emergency number.
>
> Where to find help: [Coalition Against Stalkerware: support organisations by country](https://stopstalkerware.org/resources/) · [information for survivors](https://stopstalkerware.org/stalkerware-detection-removal-and-prevention/) · [Lila.help (helplines worldwide)](https://lila.help/) · [WAVE (Europe)](https://www.wave-network.org/find-help/) · [NNEDV Safety Net](https://www.techsafety.org/resources-survivors) · [Clinic to End Tech Abuse](https://www.ceta.tech.cornell.edu/resources)

## Who it is for

- **People who worry their Android phone is being watched**, with help from a friend or advocate who can use a computer.
- **Advocates and clinics** who want a quick, explainable check and a snapshot they can keep as evidence or pass to an expert.
- It is **not** a forensic kit. For mercenary spyware (Pegasus-class) or court-grade work, talk to an expert (for example Amnesty Security Lab or Access Now's Digital Security Helpline) and see tools like MVT.

## What it checks

Every check is a declarative rule with an id, a severity (`safe`, `low`, `medium`, `high`, `critical`), a plain-language explanation and tests. The full list with details is in [docs/rules.md](docs/rules.md).

| Area | Checks |
| --- | --- |
| Published lists | Installed package names against [Echap's stalkerware indicators](https://github.com/AssoEchap/stalkerware-indicators) (stalkerware and "watchware"); with `--deep`, app-file SHA-256 against Echap's samples |
| Powerful access | Accessibility services, notification access, device admin, device/profile owner, default SMS / phone / assistant app, keyboard, usage access, "install unknown apps", and combinations of these with SMS, call log, camera, microphone, background location, overlay and file access |
| Where apps came from | Sideloaded apps (not Google Play or the phone maker's store), apps installed from a computer, apps with no icon, recently installed apps, battery-exempt apps |
| Banking-fraud / NFC-relay signs | Apps from outside a store with Accessibility + overlay + SMS; apps with an NFC card-emulation service or NFC access |
| Phone settings | Play Protect, verify-apps-over-USB, unknown sources (old Android), wireless debugging, user CA certificates, global proxy, always-on VPN and active VPN, custom Private DNS, security patch age, Android version, root signs, unlocked bootloader, Advanced Protection and intrusion logging (Android 16+) |

**Careful wording.** An app is only called stalkerware when it matches a published indicator list. Everything else is a *warning sign, not proof*: password managers, screen readers and launchers use Accessibility for good reasons, and the report says so. When something could not be checked, the report says "could not check"; it never turns missing data into "safe".

## Install

You need a computer (Windows, macOS or Linux), a USB cable that carries data, and:

1. **Node.js 22.18 or newer** from [nodejs.org](https://nodejs.org/).
2. **adb** (Android Debug Bridge), part of Google's free [SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools):
   - **Windows:** download the Windows ZIP and unzip it into your Downloads or Desktop folder (safetycatch-phone finds it there). Some phones need the maker's [USB driver](https://developer.android.com/studio/run/oem-usb).
   - **macOS:** download the macOS ZIP, or `brew install --cask android-platform-tools`.
   - **Linux:** download the Linux ZIP, or `sudo apt install adb` (Debian/Ubuntu). If the phone shows "no permissions", follow [Google's Linux setup](https://developer.android.com/studio/run/device) (plugdev group and udev rules).
3. **This tool.** It is not published to npm yet. From a copy of this repository:

   ```sh
   pnpm install --frozen-lockfile
   pnpm run build
   node dist/safetycatch-phone.mjs doctor
   ```

   (`npm link` makes the `safetycatch-phone` command available everywhere. With Node 22.18+ you can also run the source directly: `node src/bin.ts doctor`.)

## Use

1. **On the phone, turn on USB debugging.** Open Settings > About phone and tap "Build number" 7 times (Samsung: About phone > Software information > Build number). Then Settings > System > Developer options > turn on "USB debugging". Google's steps: [developer options](https://developer.android.com/studio/debug/dev-options). Note: this adds a "Developer options" menu that someone checking the phone could notice; you can turn it off afterwards.
2. **Connect the phone, unlock it, and tap Allow** on "Allow USB debugging?". Only tick "Always allow" on your own, trusted computer.
3. **Check the setup:** `safetycatch-phone doctor`
4. **Save a snapshot** (recommended; it is your evidence and lets an advocate look later without the phone):
   `safetycatch-phone collect --out my-phone-snapshot`
5. **Make the report from the snapshot:**
   `safetycatch-phone scan --snapshot my-phone-snapshot --html report.html`
   Or check the phone directly: `safetycatch-phone scan`

| Command | What it does |
| --- | --- |
| `safetycatch-phone doctor [--adb PATH] [--serial ID]` | Finds adb, checks a phone is connected and allowed, explains any problem |
| `safetycatch-phone collect [--out DIR] [--deep]` | Saves raw read-only outputs, `manifest.json` and `SHA256SUMS` to a new folder |
| `safetycatch-phone scan [--snapshot DIR] [--json] [--html FILE] [--deep] [--recent-days N] [--iocs FILE]` | Analyses a snapshot or the connected phone; prints a report, or JSON with `--json` |
| `safetycatch-phone update-iocs [--data-dir DIR] [--output FILE]` | Downloads the newest Echap indicators (the only network command) |

`--deep` also computes the SHA-256 of each installed (third-party) app file *on the phone* (`sha256sum`, read-only) and compares it with Echap's known samples. It takes longer and copies nothing off the phone.

Exit codes: `0` finished (findings or not), `1` could not finish, `2` wrong command or option.

The report always starts with safety advice, then: summary, apps to look at, phone settings to look at, good signs, what could not be checked (with manual steps where possible), what to do after the check, what data was used, and limitations. The HTML report is a single file with no scripts and no external resources.

## Privacy

- **Read-only.** Every command sent to the phone passes a strict allowlist ([src/adb/policy.ts](src/adb/policy.ts)); anything else is refused before adb starts. The exact list is in [docs/collection.md](docs/collection.md).
- **No personal content.** It reads app and settings metadata only: no messages, photos, contacts, call history, notifications, browser history, backups or logs. Settings are read one allowlisted key at a time (no `android_id`, Bluetooth name or device name).
- **On your computer only.** No telemetry, no analytics, no uploads.
- **Faster starts.** The built command turns on Node's compile cache, which keeps compiled program code (never phone data) in Node's cache folder in your temp folder. Set `NODE_DISABLE_COMPILE_CACHE=1` to turn it off.
- **Snapshots and reports are sensitive.** They show which apps are on the phone and the phone's serial number (in `manifest.json`). Store them like any other evidence: somewhere the other person cannot reach.

## Network use

Only `safetycatch-phone update-iocs` uses the network, and only when you run it:

- `https://api.github.com/repos/AssoEchap/stalkerware-indicators/commits?sha=master&per_page=1` to learn the newest commit id, then
- `https://raw.githubusercontent.com/AssoEchap/stalkerware-indicators/<commit>/{ioc.yaml,watchware.yaml,samples.csv}`.

Nothing about you or the phone is sent (the User-Agent is `safetycatch-stalkerware-check/<version>`). Downloads are HTTPS-only, refuse redirects, have timeouts and size caps, and are checked before they replace the copy you have. The result is stored in your user data folder (`%LOCALAPPDATA%\safetycatch-stalkerware-check` on Windows, `~/Library/Application Support/safetycatch-stalkerware-check` on macOS, `~/.local/share/safetycatch-stalkerware-check` on Linux, or `SAFETYCATCH_PHONE_DATA_DIR`). A pinned copy ships in `data/`, so the tool works fully offline.

## Limitations

- It only knows the stalkerware on Echap's public list and the warning signs in [docs/rules.md](docs/rules.md). New, custom or well-hidden tools can be missed. **A clean result is not proof** that a phone is free of monitoring.
- Without root, adb cannot see inside other apps, their files or their network traffic. User-installed CA certificates usually cannot be listed (the report then gives manual steps).
- It checks the phone's main user; other users and work profiles are only partly covered.
- Apps are shown by package name (for example `com.example.app`), which can differ from the name on screen. App labels need APK parsing (see [ROADMAP.md](ROADMAP.md)).
- Signing-certificate checks against Echap's certificate list are not done yet (they need the APK files; see the roadmap).
- Turning on USB debugging is itself visible on the phone, and a sophisticated monitoring app could notice it.
- Someone can also monitor a person through shared accounts (Google, iCloud), cloud backups, a second device or a tracker. This tool does not check those.
- iOS is not supported (see [ROADMAP.md](ROADMAP.md) for what is and is not possible).
- Not a forensic tool: for court-grade evidence, consult an expert.

## For advocates

See [docs/advocates.md](docs/advocates.md) for a suggested workflow, how to read the report, and evidence handling (snapshot hashes, `SHA256SUMS`, integrity check on re-scan).

## Dependencies

- **Runtime: none.** The CLI uses only Node.js built-ins (`child_process.execFile`, `fs`, `crypto`, `util.parseArgs`, `fetch`). YAML is read by a small strict parser in this repo ([src/iocs/yaml-subset.ts](src/iocs/yaml-subset.ts)) rather than a dependency.
- **Development only** (pinned exact versions): `typescript` 7.0.2, `esbuild` 0.28.2, `@types/node` 22.20.7. `pnpm audit --prod` reports 0 vulnerabilities (there are no runtime dependencies).
- **External program:** Google's `adb`, which you install yourself. It is run with `execFile` (no shell), with timeouts and output caps.

## Development

```sh
pnpm install --frozen-lockfile
pnpm run check      # typecheck + tests + build
pnpm test           # node --test on TypeScript, no build needed
pnpm run knip       # optional: unused files, exports and dependencies (Knip via pnpm dlx; also runs in CI on Linux)
```

Start-up times and sizes: [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

See [CONTRIBUTING.md](CONTRIBUTING.md), [docs/architecture.md](docs/architecture.md) and [docs/rules.md](docs/rules.md).

## Licence

Code: Apache-2.0 (see [LICENSE](LICENSE)). Rule definitions and their texts: also CC BY 4.0. Indicator data: Echap, CC BY 4.0 (see [NOTICE](NOTICE)). Copyright 2026 The SafetyCatch Authors.
