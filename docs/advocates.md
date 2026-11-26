# Guide for advocates

This guide is for advocates, clinic volunteers and helpers who check a phone with a survivor. It is not legal advice.

## Before the check

1. **Safety first.** Talk with the survivor about what happens if the person they fear notices the check or a change on the phone. Make a safety plan first. Useful resources: [NNEDV technology safety plan](https://www.techsafety.org/resources-survivors/technology-safety-plan), [Coalition Against Stalkerware: information for survivors](https://stopstalkerware.org/stalkerware-detection-removal-and-prevention/), [support organisations by country](https://stopstalkerware.org/resources/).
2. **Consent.** Only check a phone with the informed consent of the person who uses it. Explain what the tool reads (see [collection.md](collection.md)) and what it does not read (messages, photos, contacts, call history, notifications, browsing).
3. **Use a trusted computer**, ideally an organisation laptop that no one in the survivor's household can access. Reports and snapshots name the apps on the phone.
4. **Explain the visible change.** Turning on USB debugging adds a "Developer options" menu, and a monitoring app could notice it. Decide together whether to turn it off afterwards (`Settings > System > Developer options`), and whether that change could itself be noticed.

## The check

```sh
safetycatch-phone doctor
safetycatch-phone collect --out case-123-2026-11-26
safetycatch-phone scan --snapshot case-123-2026-11-26 --html case-123-report.html
```

- `collect` keeps the raw outputs. You can re-scan later with newer indicators (`safetycatch-phone update-iocs` on a computer with internet, then scan again) without the phone.
- `--deep` also fingerprints app files on the phone (slower). Use it when an app looks suspicious but is not on the list.
- `--recent-days N` changes what counts as "recently installed" (default 30). Match it to when the survivor thinks the phone was out of their sight.

## Reading the report

- **Critical**: an app matches Echap's published stalkerware list (package name or exact file). Strong evidence, but check the app family named in the details.
- **High / Medium**: warning signs (powerful access combined with installing from outside a store, banking-fraud signs, traffic interception settings). Not proof on their own. Ask: does the survivor recognise the app, and did they install it?
- **Low**: things to confirm (store apps with Accessibility, a VPN, older patches).
- **Good signs**: protections that are on.
- **What we could not check**: data the phone did not give (for example user CA certificates, which usually need root). Follow the manual steps listed.
- The install time uses the phone's clock and is shown with each app. Timelines matter: compare with when the phone was away from the survivor.
- Apps are named by package name. To find one on the phone: Settings > Apps, show system apps if needed, and look at each app's details (the package name is sometimes shown at the bottom; otherwise compare icons and names).

## Evidence handling

- The snapshot folder contains `manifest.json` (times, commands, exit codes, SHA-256 of each file) and `SHA256SUMS`. Anyone can verify it: `sha256sum -c SHA256SUMS` (Linux/macOS) or by re-running `safetycatch-phone scan --snapshot`, which reports "verified" or lists changed files.
- Keep the snapshot unchanged; copy it rather than editing it. Record where it is stored and who had access.
- `collect` refuses to write into a folder that already has files, so separate checks never mix.
- This is not a forensic acquisition. For court cases, contact a forensic expert before changing anything on the phone; the snapshot helps them decide what to collect. Do not remove apps or factory-reset before deciding about evidence.

## After the check

- Do not advise removing an app straight away. Removal can alert the person who installed it and destroys evidence. Plan it with the survivor and, if possible, a specialist.
- Remember other routes: shared Google/iCloud accounts, cloud backups, location sharing, a second phone, trackers. A clean result is not proof.
- Delete reports and snapshots from shared or temporary computers when they are no longer needed, following your organisation's retention policy.
