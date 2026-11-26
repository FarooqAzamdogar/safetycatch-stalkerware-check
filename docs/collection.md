# What `safetycatch-phone` reads from a phone

Every command below is sent as `adb -s <serial> shell <command>` and must pass the read-only allowlist in `src/adb/policy.ts` before adb is started. Nothing is installed, removed, changed or written on the phone. No messages, photos, contacts, call history, notifications, browser history, backups or logs are read.

| File in the snapshot | Command | Why |
| --- | --- | --- |
| `device_time_epoch.txt`, `device_time_local.txt` | `date +%s`, `date +%Y-%m-%dT%H:%M:%S%z` | The phone's clock, so "installed 5 days ago" is measured on the phone's own time. |
| `getprop.txt` | `getprop` | Maker, model, Android version, security patch date, build type, boot/verified-boot state. |
| `pm_list_packages_f.txt` | `pm list packages -f` | Installed apps and where each app file is. |
| `pm_list_packages_i.txt` | `pm list packages -i` | Which app installed each app (Play Store, another store, a file, a computer). |
| `pm_list_packages_s.txt`, `pm_list_packages_3.txt`, `pm_list_packages_d.txt` | `pm list packages -s` / `-3` / `-d` | Built-in apps, user apps, disabled apps. |
| `dumpsys_package.txt` | `dumpsys package` | For every app: install source, install and update times, requested and granted permissions, flags, disabled components, and which apps declare accessibility, notification, keyboard, NFC card-emulation, VPN or device-admin components. Large (often 5 to 30 MB). |
| `launcher_activities.txt` | `cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER` | Which apps show an icon in the app list (Android 7+; older phones fall back to the package dump). |
| `dumpsys_device_policy.txt` | `dumpsys device_policy` | Device admin apps, device owner and profile owners. |
| `dumpsys_role.txt` | `dumpsys role` | Default SMS, phone, assistant and home apps (Android 10+; older phones use settings). |
| `deviceidle_whitelist.txt` | `dumpsys deviceidle whitelist` | Apps excluded from battery saving. |
| `appops_*.txt` | `appops query-op --user 0 <OP> allow` for `REQUEST_INSTALL_PACKAGES`, `SYSTEM_ALERT_WINDOW`, `GET_USAGE_STATS`, `MANAGE_EXTERNAL_STORAGE` | Which apps may install apps, draw over other apps, see app usage, or read all files. Only the list of package names is read, not usage history. |
| `settings.txt` | `settings get <namespace> <key>`, one call per allowlisted key | Play Protect, USB install verification, developer options, wireless debugging, unknown sources, proxy, Private DNS, enabled accessibility services, notification listeners, always-on VPN, default SMS/phone/assistant, keyboard, Advanced Protection. Identifiers such as `android_id`, Bluetooth name or device name are never read. Values are escaped (`\n`) so they cannot add fake lines. |
| `user_ca_certs.txt` | `ls /data/misc/user/0/cacerts-added` | File names of user-installed CA certificates. Usually "Permission denied" without root; the report then gives manual steps. |
| `net_interfaces.txt` | `ls /sys/class/net` | Network interface names only (a `tun0` interface means a VPN is connected). No addresses. |
| `dumpsys_vpn_management.txt` | `dumpsys vpn_management` | Which app runs the VPN (Android 12+). |
| `service_list.txt` | `service list` | Names of system services, to see whether Advanced Protection and intrusion logging exist (Android 16+). |
| `which_su.txt` | `which su` | Whether a root (`su`) program is present. |
| `deep_apk_sha256.txt` (`--deep` only) | `sha256sum <app files>` | SHA-256 of installed third-party app files (`/data/app/.../base.apk`), computed on the phone, compared with Echap's samples. Paths are validated; at most 20 per call. Nothing is copied off the phone. |

If a command prints to stderr, it is saved next to the output as `<name>.stderr.txt`.

`manifest.json` records, for each step: the command, exit code, whether it timed out or was cut off, how long it took, its size and SHA-256. `SHA256SUMS` lists the same hashes in the format `sha256sum -c SHA256SUMS` understands.

## Commands that are refused

The allowlist refuses everything else, including `pm install/uninstall/disable/grant/clear`, `settings put/delete`, `appops set`, `am`, `content` (messages, contacts), `dumpsys notification`, `logcat`, `bugreport`, `backup`, `input`, `svc`, `reboot`, `rm`, `cat`, and any argument containing spaces, quotes, `;`, `|`, `$`, backticks or redirects. See `test/adb/policy-and-adb.test.ts`.
