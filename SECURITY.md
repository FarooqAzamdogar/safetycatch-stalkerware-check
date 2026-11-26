# Security policy

## Reporting a vulnerability

Please report vulnerabilities **privately** using GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Do not open a public issue for security problems.

Please include: what you found, how to reproduce it (synthetic data only; never send real snapshots or reports, which contain information about a real person's phone), the impact, and the version you tested.

We aim to acknowledge reports within 7 days and to agree a fix and disclosure date with you. We credit reporters who want to be credited.

## What counts as a vulnerability here

Because this tool is used by people at risk, we treat these as security issues, not just bugs:

- Any way to make `safetycatch-phone` **change the phone** (install, remove, change a setting, write a file) or run a command outside the read-only allowlist.
- Command injection through adb output, snapshot files, indicator files or arguments.
- HTML or terminal injection through phone data in reports.
- Reading files outside a snapshot folder, or writing outside the paths the user chose.
- Collecting personal content (messages, photos, contacts, call history, notifications, browsing history).
- Network use other than `update-iocs`, or `update-iocs` accepting data from unexpected hosts.
- Wording or logic that reports missing data as "safe", or that calls an app stalkerware without an indicator match.
- Report content that could put a survivor at risk (for example advising immediate removal).

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |

Only the latest release receives fixes.
