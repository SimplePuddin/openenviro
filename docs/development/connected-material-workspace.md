# Connected material workspace (PR33B FIX1)

The accepted PR33A connected-material CLI combines exact V5 source replay and declared MRF separation. PR33B extends the material routing studio with a local visual editor over that same portable solver, not a second scientific model. The existing `material-routing.html` template, its compiled hosted bytes, the thermal studio and core PWA remain unchanged. The expanded file is an explicit optional HTML download in the maintainer kit and matching SDK artifacts; it is not yet part of the public hosted catalog or the PWA offline cache. This avoids changing the accepted PWA asset budget or the hosted HTML identity before the expanded editor has been independently browser-tested.

## Workflow

1. Open `OpenEnviro_Connected_Material_Workspace.html` locally. Choose a V5 archive or the explicit synthetic routing example. Calculate a valid primary routing with at least one `FACILITY_INLET`. Until then the connected editor stays unavailable and a localized prerequisite explains the next action. A calculated routing without an inlet has a distinct recovery message.
2. In step 6 choose a blank network or the optional synthetic two-facility example (the latter requires the exact synthetic source and original allocation, allowing the explicit zero entries required by the editor). Neither computes a result automatically. The blank editor invents no capacities, provenance, component percentages or destinations.
3. Assign every inlet to one facility. Add up to four facilities and eight serial stages in total. Set declared capacity in t/h, scheduled hours in the one design day, availability %, source citation, product target components and each component's product and other-outflow shares. Reject is the remaining processed fraction, not a second independent allocation. Each stage has at least one product and supports up to eight.
4. Select every terminal stream's destination, including zero: an explicitly identified later facility or disposal/other/unresolved boundary. There are no backward/cyclic selections; the accepted solver still independently validates topology, ownership, identities and conservation. Removing a target clears its assignment rather than silently rerouting it. Editing or recalculating primary routing clears the dependent network draft with a notice. Starting a new network or loading the example replaces the draft. Any network edit removes the old calculation and disables exports.
5. Calculate and inspect selected and final totals, outside-selection wet mass, directed links, facility feeds, processed capacity, products, bypass and boundary wet/water/dry amounts. All elements and other conserved dry-mass partitions remain available in the calculation record. Download the primary routing, connected plan and report separately and keep the original archive. Import a connected plan only after recalculating the exact primary routing it identifies; import replays the plan and requires explicit recalculation. Imported numeric values are not rounded unless the user edits them. No source file, browser storage or project is modified.

The expanded editor is EN/TR/DE, local and offline with the existing restrictive CSP. The synthetic hand oracle is the accepted PR33A example: source 100 t/day, feeds 65/29, boundaries 34.5/41/24.5 and wet/water/dry closure 100/32/68. Product is not verified recovery, and no chemical/energy transformation, annualization, regulation, market or project application is implied. The scientific reference/rights/external acceptance gaps remain unchanged.

## Native failure recovery

The initial PR33B Windows browser check stopped before candidate push because the connected notice was hidden after first loading the synthetic primary routing. The actual old HTML module reproduces `sectionHidden=true, editorHidden=true, noticeHidden=true`. FIX1 distinguishes first calculation, cleared dependent draft, and no-inlet states, disables network entry until a valid routing exists, and keeps notice localization tied to the state. The new small DOM fixture runs the actual built module, event handlers and embedded scientific solver, checks manual editing and replay, and refuses stale or tampered records. It does not implement real layout, native browser event dispatch, or filesystem downloads and is **not** browser acceptance. The full original browser and independent Python file replay checks remain required. Failure diagnostics now preserve the actual visible state and a screenshot when Chromium can provide them.

## Reproduce and validate

From a clean source tree with the locked Node 24/web TypeScript dependencies and Chromium:

```bash
node --import ./tools/connect/deny_net.mjs --test --test-reporter=tap tools/studios/connected-material-editor.test.mjs
node tools/studios/build_connected_workspace.mjs . /tmp/OpenEnviro_Connected_Material_Workspace.html
node --experimental-vm-modules tools/studios/verify_material_embedded.mjs /tmp/OpenEnviro_Connected_Material_Workspace.html
node --experimental-vm-modules tools/studios/verify_connected_embedded.mjs /tmp/OpenEnviro_Connected_Material_Workspace.html
node --experimental-vm-modules tools/studios/verify_connected_state.mjs /tmp/OpenEnviro_Connected_Material_Workspace.html
node tools/studios/verify_material_browser.mjs /tmp/OpenEnviro_Connected_Material_Workspace.html /tmp/oe-connected-legacy-browser
node tools/studios/verify_connected_browser.mjs /tmp/OpenEnviro_Connected_Material_Workspace.html /tmp/oe-connected-browser
python -B tools/studios/verify_connected_workspace.py --html /tmp/OpenEnviro_Connected_Material_Workspace.html --browser-dir /tmp/oe-connected-browser --out /tmp/oe-connected-replay.json
```

The builder compiles the actual portable source graph and checks a separate 1 MiB limit. The SDK workflow has dedicated Windows and Ubuntu matrix jobs, a bounded 15-minute job envelope, original 21 browser tasks on the expanded variant, and 12 connected tasks (strengthened notice and no-inlet assertions) including manual entry, structure edits, downloads, refusal, stale state, three locales and three viewports. The verifier independently recalculates actual browser downloads using the accepted Python engine and binds the result to exact source and file identities. CI artifacts retain HTML, both task reports, screenshots and the three downloaded files. The native installer requires all prior gates plus the expanded workspace and independent replay, and backs up the new files. Preparation with a different compiler/runtime or blocked browser is not platform acceptance, and the local HTML must pass before it is presented as verified.
