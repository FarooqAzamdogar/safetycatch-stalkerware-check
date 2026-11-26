# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-11-26

### Added
- `ag-phone doctor`: finds adb (`--adb`, PATH, SDK folders, common unzip folders), checks the phone is connected and authorised, and explains fixes in plain language with links to Google's official pages.
- `ag-phone collect`: read-only snapshot of a phone (raw outputs, `manifest.json`, `SHA256SUMS`); `--deep` adds on-phone SHA-256 of installed app files.
- `ag-phone scan`: analyses a snapshot or a connected phone; terminal, `--json` and self-contained `--html` reports, safety guidance first.
- `ag-phone update-iocs`: downloads Echap stalkerware indicators (the only network command); pinned copy of commit 426156175adc in `data/`.
- 48 declarative rules: Echap package and sample-hash matches, powerful access (Accessibility, notification access, device admin and owner, default SMS/phone/assistant, keyboard, usage access, install permission), install source (sideloaded, adb-installed, hidden icon, recent, battery-exempt), banking-fraud and NFC-relay signs, and phone posture (Play Protect, USB install verification, unknown sources, wireless debugging, user CA certificates, proxy, always-on VPN, VPN, Private DNS, patch age, Android version, root, bootloader, Advanced Protection and intrusion logging).
- Read-only command allowlist enforced before adb runs.
- Parsers for `getprop`, `pm list packages`, `dumpsys package` (Android 5 to 16 layouts), `dumpsys device_policy`, `dumpsys role`, `dumpsys deviceidle`, `appops query-op`, launcher query, settings, CA folder listing, network interfaces, `dumpsys vpn_management`, `service list`, `which su`, `sha256sum`.
- Synthetic fixtures: clean phone, indicator-listed stalkerware, banking-trojan-like app, user CA plus always-on VPN, malformed/truncated output, Android 5.1, Android 16 with Advanced Protection.
