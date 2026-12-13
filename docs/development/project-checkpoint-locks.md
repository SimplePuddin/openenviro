# Explicit checkpoint coordination (PR37B / OE-130)

## Scope and decision

PR37A owns the live city revision in memory. This increment protects two existing explicit save slots, `openenviro.shared-project.v1` and `openenviro.guided-draft.v1`, rather than introducing a second live owner or migrating historical archives. A check followed by a write outside a lock is not a multi-writer transaction.

Both current browser writers use the origin's native Web Locks manager. A lock is exclusive and keyed by the existing storage key. The save parses and serializes a detached snapshot before requesting the lock, compares the exact previously read bytes with current storage synchronously inside the lock and writes only on equality. A missing capability, busy lock, stale baseline, invalid/oversized payload or failed storage operation refuses the save. There is no unlocked fallback. Explicit resume reads the newer record; the rejected attempt keeps the current draft. The two keys can progress independently. No server, new storage key, permission prompt, model formula or archive version is added. The original V1 bytes and preview/apply separation remain intact.

## Boundaries

This is a cooperative, same-origin browser protocol in secure contexts (including loopback). It does not coordinate old application tabs, direct localStorage scripts, storage clearing or external tooling which bypasses the lock. Identical-byte ABA changes are not detectable. It is not a persistent live revision ledger, cross-device synchronization or global facility/lab transaction owner. An unsupported browser can still use the preview and export paths, but cannot make an unsafe explicit checkpoint write. Existing saved records are not deleted or silently migrated. A full durable revision ledger and explicit approval of external proposals require a separate versioned design and tests.

## Acceptance

Keep every prior case identity and add 12 deterministic lock cases and one lossless grouped project copy case. Expand the existing real browser tasks with a separate same-origin window holding the native lock, refusal during contention, refusal after the competing write, explicit resume and subsequent save, and guided first-save conflict/recovery; verify offline save bytes as well. The fixture uses an iframe window, not a mock lock or a second top-level user session. The deterministic scheduler tests are not a substitute for actual browser execution. Existing preview and guided text is kept in a lazy copy group; measured emitted data bytes are not a full production build size. The production hard budgets, source-bound identity checks, installed SDK matrices, old browser checks, candidate CI and exact deployment gates are unchanged.
