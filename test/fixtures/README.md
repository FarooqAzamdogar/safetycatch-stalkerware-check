# Test fixtures

Every fixture is **synthetic**: written by hand to look like real `adb` output from different Android versions and phone makers, but describing no real person or phone. Serial numbers, install times and folder names are made up. Hostnames use `*.example` / `*.test` and IP addresses use documentation ranges (192.0.2.0/24, 198.51.100.0/24).

Package names of well-known apps (WhatsApp, Spotify, Bitwarden, ...) are used to make fixtures realistic. Stalkerware and watchware package names (`com.systemservice`, `com.wondershare.famisafe.kids`) come from Echap's public indicator list so indicator matching can be tested end to end; one Echap sample SHA-256 is used for the `--deep` hash match. These are inert strings.

| Folder | Phone | What it tests |
| --- | --- | --- |
| `snapshots/clean` | Samsung Galaxy A54, Android 15 | No findings; good signs; CA folder not readable ("could not check") |
| `snapshots/stalkerware` | Samsung Galaxy A12, Android 11 | Echap-listed package (TheTruthSpy family), hidden icon, Accessibility, notification access, device admin, Play Protect off, old patch; `--deep` hash match; Android 11 dump layout |
| `snapshots/banking-trojan` | Redmi Note 12, Android 13 | Dropper with "install unknown apps" installs an app with Accessibility, overlay, default-SMS role and an NFC card-emulation service |
| `snapshots/ca-vpn` | motorola edge 40, Android 15 | User CA certificates plus always-on VPN with lockdown, global proxy, custom Private DNS, wireless debugging, USB install verification off |
| `snapshots/malformed` | (generic) | CRLF/CRCRLF line endings, garbage and binary noise, unterminated property, package dump cut off mid-package, unsupported commands, empty and missing files, hostile settings value, HTML/terminal injection strings |
| `snapshots/legacy` | LG K8, Android 5.1 | Old layouts (`userId=`, `grantedPermissions:`), no `cmd`/role/deviceidle/appops, global unknown sources, watchware app, launcher fallback |
| `snapshots/android16` | Pixel 9, Android 16 | Advanced Protection on, intrusion logging service present, store password manager with Accessibility (low, not "spyware") |

The files are raw outputs exactly as `safetycatch-phone collect` stores them (without `manifest.json`, so integrity shows as "no manifest"). `.gitattributes` stops git from changing their line endings.
