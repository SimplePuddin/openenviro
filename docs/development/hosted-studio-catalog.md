# Hosted optional studio catalog (accepted PR30B; PR31C extension candidate)

## User path

Open `https://simplepuddin.github.io/openenviro/studios/` or the README's Optional studios link. Choose English, Turkish or German instructions. Open the Studio online, or explicitly download `OpenEnviro_City_Thermal_Studio.html` for use without internet. It is the exact same self-contained file on both paths. The catalog states the file size, SHA-256, source commit and engineering scope; it contains no scripts, tracking, accounts or automatic module installation. The Studio does not change the main project or automatically share files. Its accepted V1 city and thermal JSON input and output restrictions remain unchanged.

## Measured distribution decision

The accepted PR30A FIX2 PWA has 110 files totaling 1,194,116 bytes against its unchanged 1,200,000-byte full offline limit. The Windows and Ubuntu SDK Readiness #97 artifacts (16499937884 and 16500205318) contain the same 251,229-byte Studio with SHA-256 `8236d33570ba76c4660e1f263d26bfaa2cd5ae54d343c979f14187eb3ce79ea5`. Each reported 13 actual offline browser checks and all nine language/viewport combinations. They are not external scientific review.

The PR30B Pages staging directory contains the 110 exact core files plus exactly `studios/index.html`, `studios/city-thermal.html` and `studios/manifest.json`. The core distribution remains an independently inspected, byte-identical directory. The staged annex is capped at 1 MiB + 32 KiB; the accepted Studio remains subject to the existing 1 MiB limit and exact hash pin. The core worker already ignores non-inventory paths (only root navigation has a special shell fallback); there is no new cache registration or offline assumption for the hosted catalog. A saved standalone HTML works offline; the hosted URL requires a connection. The optional studio is not a PWA migration or registry release.

The catalog is discovered via README and its direct Pages URL. No main-app navigation link is added in this increment; the exact PWA bytes are intentionally preserved. A future main-app link or shared live project integration must meet measured budgets and all existing acceptance gates.

## Verification and failure behavior

`tools/studios/hosted_catalog.py` verifies the accepted Studio hash, core manifest/worker and each core file; it copies into a new directory outside the source and distribution, refuses path collisions, unknown files, mismatched bytes and invalid templates, then verifies the exact combined inventory. A separate JSON manifest binds the catalog and Studio to the candidate source commit. `tools/development/test_hosted_catalog.py` covers acceptance, same-size corruption, stale/mixed live snapshots, unsafe extra files, path collisions and unavailable responses. The existing core Pages verifier is unchanged.

Both candidate and main CI assemble the same staged distribution and require `verify_catalog.mjs` to navigate a local HTTP server in real Chromium, verify the three language sections and primary link geometry at 320, 768 and 1280 px, download the actual exact HTML, open the hosted Studio, and check no external HTTP requests or runtime exceptions. The existing 13 file-based offline Studio checks still run on both SDK OS jobs. The native installer repeats the local HTTP catalog gate and requires candidate CI before the expensive full native suite. Only main deploys the staged Pages directory. After exact main CI, the installer verifies every core byte as before and independently fetches all three optional files (manifest before and after), matching local bytes and candidate commit. It stops before final acceptance if either live check fails and preserves reports in the private backup. The existing sanitized native receipt schema remains a core-acceptance record; the additional catalog browser/staging evidence is a separate CI artifact, and exact live annex comparison is in the private installation evidence. No human usability, new scientific validation or live acceptance is implied by a preparation test.

## PR31C: two explicit tasks

The accepted PR31B material routing studio is a distinct V5 archive workflow, not a conversion of a V1 city project. The same three language sections now distinguish the V1 thermal alternative from V5 component routing. Each has its own input requirements, limitation, online link and explicit offline HTML download. Both files are read-only previews; no facility treatment or recovery is inferred.

The material HTML was accepted in exact main SDK Readiness #105 (48865683871, commit `0d4aa84bd1318ca818d2073d867de737471eaedd5125a33a99e62537a71415bb`). Windows artifact 16563878184 and Ubuntu artifact 16565610405 both contain 465,396 bytes with SHA-256 `d487a1b26387aa08df5f93910241e8225056d4262cc0c4e8313ee675618896c9`, each with 15 browser checks, nine language/viewport pairs, no overflow, no HTTP requests and no uncaught exceptions. The accepted thermal file keeps its original identity. The preparation stage against the accepted Pages core measured 727,387 annex bytes across four files, below the existing separate 1 MiB + 32 KiB bound; all 110 core files and 1,194,116 bytes were unchanged.

The catalog manifest retains its versioned list and adds `material-routing.html`; both pins are mandatory. CI builds both from locked source and rejects a differing HTML hash. The actual HTTP browser check now verifies discovery without downloading either HTML, both actual download byte identities and both online empty-state starts. Exact local/live comparison brackets all four annex files with the manifest, with no core acceptance waiver. Preparation is not deployment acceptance. The optional annex is not automatically cached, and no main workspace link, new SDK/tool, model equation or archive migration is introduced in this slice.

## PR32A candidate

The material studio gains a same-project [decision comparison](material-routing-decision.md); its new candidate HTML pin is 480,183 bytes, SHA-256 `b2b908ef2e92db58ae88026106bf49365b49b7735b44b098d9e1f33e35b4b379`. The prior accepted pin above is historical. New exact Windows/Linux browser and hosted gates must pass before promotion. The thermal HTML and main PWA are unchanged.

## OE-110 / PR35C candidate

The existing `studios/material-routing.html` URL and download filename now point to the extended connected study, with the original standalone build retained for the installed Connect replay. The FIX2 laboratory reported 599,001 bytes and SHA-256 `3c6d89cff5f954527c1a7d5d7f40fbb6ca6368dfcce7b9d98e4be88d5655c038` for the extended file, and 482,167 bytes for the original routing variant. These pins are not deployment evidence. The source changes include a localized separate-tab catalog link from the main application; production size limits, explicit offline download, and independent exact-byte live acceptance remain mandatory. No application to the original project, recovery claim, scientific acceptance or registry publication is implied.

### PR35C FIX2: browser count contract

The FIX1 candidate (`9484266398020ebc1de3b17ec6527eea8ae2a877f17c789639adf8b1f26dcc02`) passed SDK Readiness ([49065070830](https://github.com/SimplePuddin/openenviro/actions/runs/49065070830)); its web CI failed the production browser gate ([49065070817](https://github.com/SimplePuddin/openenviro/actions/runs/49065070817)). The supplied native log ended with `248 !== 247`. The one new discovery check was absent from the aggregate acceptance formula. FIX2 explicitly declares the additive group, retains the previous 247-check requirement, verifies the seven exact workspace check identities and rejects missing, duplicate, replaced or extra checks in the early UX test. The production runtime still requires exactly 248 successful checks and all previous release gates. This is a verification repair, not a new product feature or a deployment receipt.

## PR39A candidate: third, synthetic residue studio

The existing catalog link in the main application discovers `studios/residue-storage.html` in all three languages. It is the exact PR38EF synthetic upstream workspace, not an importer for arbitrary live projects. CI generates it from tracked analytic fixtures and pins the previously accepted 40,351 bytes. The two earlier studio HTML identities are unchanged. Staging and live comparison now require five files (manifest bracketed), with no increase to the separate 1 MiB + 32 KiB annex budget. Preparation generated 904,725 total annex bytes with real HTML on a fixture core; production byte and real browser acceptance must still run. The actual HTTP browser task checks all three downloads, startup and independent synthetic daily/annual comparison, with the old file-based residue tasks retained. The core application has no source change and the candidate must preserve its accepted shell and hard budgets. No new PWA cache entries or published SDK tools.

## PR39E candidate: hosted own-project

The optional fourth catalog entry opens `studios/own-project.html` (HTTPS or local secure context). It retrieves only the fixed public program transport `own-project.oehtml`, not project data. A modern browser must support WebCrypto and `DecompressionStream('deflate-raw')`; unsupported or corrupt downloads fail closed. Explicit retry, open and standalone HTML download are available. The accepted standalone program starts empty and retains its existing language switch, local file replay and `.oeworkspace` workflow. No user source upload, service-worker registration or automatic core cache addition.

The deterministic OEHOST1 public program transport has a magic header, big-endian block count, then bounded pairs of decoded and compressed lengths followed by raw-DEFLATE blocks. It stores the original HTML prefix/suffix and canonical ordered import-map module texts; reconstruction restores the original base64 module URLs. This is not a new project archive format. The launcher verifies fixed byte lengths and SHA-256 for both transport and reconstructed HTML. Independent Python zlib reconstruction verifies the exact bytes in staging and live publication. The 656,415-byte accepted program has a 141,308-byte transport. The original three hosted HTML files are unchanged. Both the 1,081,344-byte optional annex cap and the 1,200,000-byte PWA cap remain unchanged.

Acceptance requires 11 emitted launcher checks, all 16 catalog browser tasks and nine additional launcher layouts, actual standalone HTML and study/result downloads, refusal/retry after corruption, and zero further HTTP requests during local study replay. The separate offline browser suite and all earlier native/CI/live gates remain mandatory. The candidate is not a deployment or external scientific acceptance.


## PR39F candidate: direct staging program refresh

PR39E was accepted by main CI/CD 49195016311, SDK Readiness 49195016178 and the exact native receipt. PR39F changes the fourth studio only: 661,819 program bytes, 142,710 OEHOST1 bytes. The former 656,415-byte program remains in its accepted historical commit. The three earlier hosted HTML identities, PWA shell and both publication caps remain unchanged. All hosted transport, browser and live byte gates are mandatory for the new program identity.


## PR39G candidate: guided upstream program refresh

PR39F FIX1 accepted at 83d2f36392dc by exact main runs 49200839834 and 49200839786 plus native receipt. Only the fourth program is refreshed: 673,183 exact HTML bytes, 151,486 deterministic OEHOST1 bytes. Catalog and launcher copy identify the V5 starting point; all earlier standalone HTML identities, fixed annex and transport limits, PWA bytes, existing launcher routes and integrity gates remain unchanged. Real hosted acceptance is still required.


## PR39H candidate: partial study program refresh

PR39G accepted at 31d915faa330 by main runs 49204714296 and 49204714237 plus native receipt. Only the fourth program is refreshed: 680,350 exact HTML bytes, 147,514 deterministic OEHOST1 bytes. Older standalone HTML, PWA shell, archive versions and publication bounds remain unchanged; actual hosted acceptance is mandatory.


## PR39I candidate: two-product program refresh

PR39H accepted at 28cbca576dd3 by main runs 49208237305 and 49208237299 plus native receipt. Only the own-project program is refreshed: 682,661 exact HTML bytes, 148,184 deterministic OEHOST1 bytes. Earlier standalone HTML, PWA shell, archive formats and publication bounds remain unchanged.
