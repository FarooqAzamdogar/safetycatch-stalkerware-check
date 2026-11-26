# Rules

Rules are data, defined in [`src/rules/rules.ts`](../src/rules/rules.ts). Each has an id, a severity, a confidence, a condition over **facts**, the data sources it needs, and four plain-language texts in [`src/i18n/en.ts`](../src/i18n/en.ts) (`rule.<id>.title`, `.what`, `.why`, `.next`). Every rule has positive and negative tests in `test/rules/rules.test.ts`.

- **Severity**: `safe` (good sign), `low`, `medium`, `high`, `critical`. Only matches against a published indicator list can be `critical`.
- **Confidence**: `indicator` (matched Echap's published list) or `heuristic` (a warning sign, not proof). Heuristic rules never call an app spyware or stalkerware; a test enforces this.
- **Three-valued logic**: a fact can be true, false or unknown. A rule only fires when its condition is definitely true. If a needed data source is missing, the rule is listed under "What we could not check"; if a fact is unknown for some apps (for example the package dump was cut off), the rule is listed as "partly checked". Missing data never becomes "safe".
- "Outside an app store" (`nonStore`) means: not a built-in app, and the installer is not Google Play or a phone maker's store (Samsung Galaxy Store, Huawei AppGallery, Honor, Xiaomi, OPPO/realme/OnePlus, vivo, Amazon). Alternative stores such as F-Droid count as outside, and the report names them so people can judge.

Rule definitions and their texts are licensed Apache-2.0 and CC BY 4.0.

## All rules

| Id | Severity | Confidence | Title | Fires when | Needs |
| --- | --- | --- | --- | --- | --- |
| `ioc.stalkerware-package` | critical | indicator | App on a published stalkerware list | package is on Echap's stalkerware list, and not a built-in app | packages |
| `ioc.stalkerware-package-system` | high | indicator | Built-in app with a name on the stalkerware list | package is on Echap's stalkerware list and is a built-in app (possible name clash, or hidden by root) | packages |
| `ioc.watchware-package` | high | indicator | Monitoring app on a published list | package is on Echap's watchware list | packages |
| `ioc.stalkerware-apk-hash` | critical | indicator | App file matches a known stalkerware sample | `--deep`: app file SHA-256 equals an Echap sample | apkHashes |
| `app.monitoring-combo` | high | heuristic | App from outside an app store with many powers to watch the phone | outside a store, has Accessibility or notification access or device admin, and at least 4 of: Accessibility, notification access, device admin, overlay, SMS, call log, background location, camera, microphone, asks to install apps, usage access, all-files access | packages, dumpsysPackage, settings |
| `app.monitoring-combo-store` | medium | heuristic | App with many powers to watch the phone | same combination, app from a store | packages, dumpsysPackage, settings |
| `app.accessibility-nonstore` | medium | heuristic | App from outside an app store can read the screen | outside a store and has an enabled Accessibility service | packages, settings |
| `app.accessibility-store` | low | heuristic | App can read the screen (Accessibility access) | store app with an enabled Accessibility service | packages, settings |
| `app.notification-listener-nonstore` | medium | heuristic | App from outside an app store can read your notifications | outside a store, has notification access | packages, settings |
| `app.notification-listener-store` | low | heuristic | App can read your notifications | store app with notification access | packages, settings |
| `app.device-admin-nonstore` | medium | heuristic | App from outside an app store is a device admin | outside a store, active device admin | packages, devicePolicy |
| `app.device-manager` | medium | heuristic | This phone is managed by an app | store app is device owner or profile owner | packages, devicePolicy |
| `app.device-manager-nonstore` | high | heuristic | App from outside an app store controls this phone | app from outside a store is device owner or profile owner | packages, devicePolicy |
| `app.sms-role-nonstore` | high | heuristic | Text messages go to an app from outside an app store | outside a store, default SMS app | packages, roles |
| `app.dialer-role-nonstore` | medium | heuristic | Phone calls go through an app from outside an app store | outside a store, default phone app | packages, roles |
| `app.assistant-role-nonstore` | medium | heuristic | Digital assistant is an app from outside an app store | outside a store, default assistant | packages, roles |
| `app.keyboard-nonstore` | medium | heuristic | Keyboard from outside an app store | outside a store, default keyboard | packages, settings |
| `app.usage-access-nonstore` | low | heuristic | App from outside an app store can see which apps you use | outside a store, usage access allowed | packages, appops |
| `app.can-install-apps-nonstore` | medium | heuristic | App from outside an app store can install other apps | outside a store, "install unknown apps" allowed | packages, appops |
| `app.can-install-apps-store` | low | heuristic | App can install other apps | store app with "install unknown apps" allowed | packages, appops |
| `app.sideloaded` | low | heuristic | App installed from outside an app store | outside a store | packages |
| `app.installed-by-adb` | medium | heuristic | App installed from a computer | installer is `com.android.shell` (adb install) | packages |
| `app.hidden-icon-nonstore` | medium | heuristic | App from outside an app store has no icon | outside a store, enabled, no launcher activity | packages, launcher |
| `app.recent-nonstore` | low | heuristic | Recently installed from outside an app store | outside a store, first installed within `--recent-days` (default 30) by the phone's clock | packages, dumpsysPackage |
| `app.battery-exempt-nonstore` | low | heuristic | App from outside an app store can run in the background all the time | outside a store, user battery-optimisation exemption | packages, deviceIdle |
| `fraud.overlay-accessibility-sms` | high | heuristic | Warning signs seen in banking-fraud apps | outside a store, Accessibility, overlay and SMS access (or default SMS app) | packages, settings, appops, dumpsysPackage |
| `fraud.nfc-card-emulation-nonstore` | high | heuristic | App from outside an app store can act as a payment card | outside a store, declares an NFC host-card-emulation service | packages, dumpsysPackage |
| `fraud.nfc-access-nonstore` | medium | heuristic | App from outside an app store can read contactless cards | outside a store, requests NFC, no card-emulation service | packages, dumpsysPackage |
| `device.play-protect-off` | medium | heuristic | Google Play Protect is turned off | `package_verifier_enable=0` or `package_verifier_user_consent=-1` | settings |
| `device.adb-install-verification-off` | medium | heuristic | Apps installed from a computer are not checked | `verifier_verify_adb_installs=0` | settings |
| `device.unknown-sources-legacy` | medium | heuristic | Phone allows apps from unknown sources | Android 7 or older with `install_non_market_apps=1` | settings, getprop |
| `device.wireless-debugging-on` | medium | heuristic | Wireless debugging is on | `adb_wifi_enabled=1` | settings |
| `device.user-ca-certs` | medium | heuristic | Extra security certificates are installed | user CA certificate files listed (and no VPN) | userCaCerts |
| `device.user-ca-plus-vpn` | high | heuristic | Traffic could be read: extra certificate and VPN | user CA certificates and an active or always-on VPN | userCaCerts |
| `device.global-proxy` | high | heuristic | Internet traffic goes through a proxy | global HTTP proxy set | settings |
| `device.always-on-vpn-nonstore` | high | heuristic | All traffic is forced through a VPN app from outside an app store | always-on VPN app is outside a store (or not installed) | settings, packages |
| `device.always-on-vpn-store` | low | heuristic | An always-on VPN is set | always-on VPN app from a store | settings, packages |
| `device.vpn-active` | low | heuristic | A VPN is connected | a `tun`/`ppp`/`ipsec`/`wg` interface exists and no always-on VPN | network |
| `device.private-dns-custom` | low | heuristic | Custom Private DNS server | Private DNS hostname that is not a well-known public resolver | settings |
| `device.patch-old` | low | heuristic | Security updates are a few months old | patch older than 90 days (phone clock) | getprop |
| `device.patch-very-old` | medium | heuristic | Security updates are more than a year old | patch older than 365 days | getprop |
| `device.android-unsupported` | medium | heuristic | Old Android version | Android 12L or older (SDK < 33) | getprop |
| `device.root-signs` | high | heuristic | Signs the phone is rooted | `su` found, a root-manager app installed, or a debuggable "user" build | packages |
| `device.bootloader-unlocked` | medium | heuristic | The phone's system software can be replaced | `ro.boot.flash.locked=0`, verified boot "orange" or vbmeta "unlocked" | getprop |
| `device.advanced-protection-off` | low | heuristic | Advanced Protection is available but off | Android 16+ (or service present) and `advanced_protection_mode` not 1 | getprop, settings |
| `device.play-protect-on` | safe | heuristic | Google Play Protect is on | Play Protect settings on | settings |
| `device.patch-recent` | safe | heuristic | Recent security update | patch 90 days old or newer | getprop |
| `device.advanced-protection-on` | safe | heuristic | Advanced Protection is on | `advanced_protection_mode=1` (intrusion logging service shown if present) | getprop, settings |

## Facts

Facts are computed in [`src/model/build.ts`](../src/model/build.ts). The main ones:

| Fact | Source |
| --- | --- |
| `system` | `SYSTEM` flag in `dumpsys package`, `pm list packages -s`, or an app file on a system partition |
| `nonStore`, `installedByAdb` | `installerPackageName` (dumpsys) or `pm list packages -i` |
| `accessibility`, `notificationListener`, `keyboard` | `settings get secure enabled_accessibility_services` / `enabled_notification_listeners` / `default_input_method` |
| `deviceAdmin`, `deviceManager` | `dumpsys device_policy` |
| `smsRole`, `dialerRole`, `assistantRole` | `dumpsys role` (Android 10+) or settings (older) |
| `overlay`, `canInstallPackages`, `usageAccess`, `allFilesAccess` | `appops query-op` |
| `smsAccess`, `callLogAccess`, `backgroundLocation`, `camera`, `microphone` | granted permissions in `dumpsys package` (before Android 10, any location grant counts as background) |
| `nfcHce`, `nfcPermission` | resolver tables and requested permissions in `dumpsys package` |
| `noLauncherIcon` | launcher query (or, on old phones, the package dump minus disabled components) |
| `recentlyInstalled` | `firstInstallTime` compared with the phone's clock |
| `batteryExempt` | `dumpsys deviceidle whitelist` (user entries) |
| `indicatorStalkerware`, `indicatorWatchware`, `indicatorSample` | Echap indicator set |

## Writing a new rule

See [CONTRIBUTING.md](../CONTRIBUTING.md#adding-a-rule).
