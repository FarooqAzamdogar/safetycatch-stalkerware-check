# Data

## echap-indicators.json

A converted copy of **Echap's stalkerware indicators**, used offline by `safetycatch-phone scan`.

- Source: https://github.com/AssoEchap/stalkerware-indicators (files `ioc.yaml`, `watchware.yaml`, `samples.csv`)
- Pinned at commit `426156175adc84af7fbdd41486c046f9ecb40436` (2026-10-20), retrieved 2026-11-26
- Contents: 176 apps (149 stalkerware, 27 watchware), 643 Android package names, 486 signing-certificate SHA-1 fingerprints, 3228 sample SHA-256 hashes
- Licence: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/), by Echap and contributors. See [NOTICE](../NOTICE) for the full attribution and the list of changes.
- Changes: converted to JSON; network indicators (websites, C2 domains and IPs), distribution sites and iOS bundle IDs were removed so no live malicious hostnames are stored in this repository.
- The SHA-256 of each upstream file is recorded in `source.files`, so the conversion can be checked against upstream.

Echap: "these indicators are not providing a complete detection of stalkerware applications ... No detection based on these indicators should not be understood as having no stalkerware installed."

To refresh this copy (maintainers): `node src/bin.ts update-iocs --output data/echap-indicators.json`, then review the diff and update NOTICE.

Users get newer data with `safetycatch-phone update-iocs`, which stores it in their own data folder, not here.
