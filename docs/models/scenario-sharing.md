# Local scenario sharing and classroom exercises

The versioned `#oe-share-v1.` URL fragment transports a canonical city-input snapshot as UTF-8 JSON encoded with unpadded base64url. It is neither encrypted nor authenticated. Anyone with the URL can decode the entire snapshot, including its city name and provenance note. Do not put confidential, personal or proprietary inputs in shared links. Although normal HTTP requests omit the fragment, browser history, extensions, screenshots and recipients can retain it. The app does not transmit a fragment to an application server. A link does not include the local library, saved record identifiers or timestamps, independent lab settings, Academy history, calculated outputs, or unapplied edits. The city scenario's own input ID is included.

The receiver reviews the exact input JSON before saving a **new** local record. Receiving a link, previewing it or dismissing it never loads an active scenario or writes storage. The existing library validation, capacity and stale-tab protection govern saving. Applying a record is a separate existing library action. Foreign origins, alternate paths, query strings, invalid UTF-8, unknown schemas, malformed base64url, noncanonical JSON and invalid engineering inputs are rejected; there is a 12,000-character fragment cap. Use JSON export/import where sharing services truncate links or the link exceeds its cap. Long fragments remain local to the browser; the route maps the share namespace to the scenario workspace.

## Synthetic classroom pack

Run from the repository root with Node 24 or newer:

```sh
node tools/science/classroom_pack.mjs ../openenviro-classroom-pack
```

The destination must not exist. Three synthetic, non-site-specific scenarios, a student task sheet and a separate teacher answer key are generated. No private course data is used. The fixed arithmetic answers are checked against the real city solver. Share only the student sheet and scenario JSON files; the teacher key is not a security boundary or an authenticated gradebook. Students should submit the software tag/commit, their input JSON, calculations with units and any assumptions. The live web version can change. The first three exercises cover material balance, geometric growth and diversion alternatives. They do not establish independent field validation or constitute an instructor account or secure assessment system.
