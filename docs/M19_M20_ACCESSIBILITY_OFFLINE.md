# M19.03–M20: presentation, accessibility and offline build

## Changes and supported scope

- Existing M19.03 local decimal fields are retained; the central city editor now also uses the same canonical decimal adapter. Scientific core validation still determines domain validity, chronology and integer constraints. No grouping separator is removed. The standalone landfill geometry editor and other legacy numeric controls are not all migrated by this milestone.
- Population arithmetic/geometric and three gas/energy/climate charts have data alternatives sourced from their actual series, with row and column headers, captions and a named keyboard-focusable scroll region. Population legend and table controls are localized; numeric display is rounded only for presentation. Gas line patterns distinguish the series without requiring color perception.
- The dashboard's annual schedule and waste allocation table have named scroll regions and explicit table semantics; compost and selected gas table headers are improved. These changes are not a complete accessibility audit of every remaining chart, diagram, dialog or external assistive technology.
- Responsive styles keep the new chart tables inside their own scroll areas and allow long text and form controls to wrap. The browser gate tests 320, 360, 768 and 1280 CSS pixel viewports and reports remaining full-page overflow as a warning. No page-wide clipping is used to conceal overflow.

## Production PWA

The Vite production build produces `manifest.webmanifest`, 192/512 pixel icons, `sw.js` and `openenviro-shell.json`. The manifest uses relative scope and start URL; the deployed app still lives at `/openenviro/`. The build lists and SHA-256 hashes all published static files (including lazy Academy and XLSX reader chunks and population templates). The service worker downloads and verifies the entire bounded shell before activation; a failed install cannot activate a partial cache. Only GETs for exact known build assets and root/index navigations inside the app scope are served from that version's cache. Unknown paths, other origins and user data are not cached.

1. Open the production application online in a secure context (HTTPS or localhost).
2. Wait for the localized offline-ready status. Use the browser's native installation menu or the install button when offered. Browser installability varies by platform.
3. The application can reload offline once all assets are available. This is not a guarantee of a first visit with no network, nor permanent storage: browsers may evict cache data. Export valuable scenarios and Academy backups.
4. When an update has downloaded, save your scenario, close all app tabs and reopen. The worker deliberately does not force an update or reload unsaved data. Old scoped caches are removed after safe activation; unrelated caches and localStorage are preserved.

The worker runs only in production builds. It must be served from HTTP(S) at the configured base path; opening index.html with file:// is not supported. No new frontend dependencies or external service are required. Changes to hosting/base path require corresponding validation.

## Automatic quality gate

Run from the repository root after a production build:

```sh
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run lint
npm --prefix apps/web run build
node tools/verify_web_release.mjs
```

The browser gate uses a local installed Chrome/Edge/Chromium (or explicit `OPENENVIRO_BROWSER` executable) and a temporary independent profile. It serves the real built application on a loopback HTTP port; it does not touch the user's existing browser profile or open public sites. It verifies production shell hashes, keyboard skip link, localized decimal entry and rejection, chart table semantics, narrow-screen chart scrolling, actual service-worker cache coverage, saved language across an offline reload, offline Academy loading and template fetches, and uncaught runtime exceptions. It prints remaining full-page overflow warnings instead of treating the absence of such warnings as WCAG certification. The existing CI workflow runs this gate before uploading its website artifact. No browser is silently skipped.

## Limits

This is a targeted Chromium automated gate, not a WCAG 2.2 conformance claim or a substitute for assistive-technology, keyboard-only human, Firefox/Safari/iOS or actual installed-app testing. PDF uses native print. Formula workbook coverage remains as documented in M18.05. Scientific results are screening-level and require independent engineering review. M20 release can be considered locally validated only after the real production build and browser gate pass; CI/deployment is a separate gate. No GitHub Release or package registry publication is part of this batch.
