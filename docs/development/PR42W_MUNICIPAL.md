# Explain an investment decision to a municipality

Start the installed local Scientific Studio with `OpenEnviro_Scientific_Studio.cmd`. In **Follow compost to a buyer**, approve the synthetic city or open a compatible approved project. Choose **Compare investments**, enter the assumptions or load the synthetic example, then calculate. Select a digestion share to set the focus of **Municipal report**. The full study period is included even if you inspect a single year on screen.

## Read the result

1. Check the project, source labels, start year and horizon. The [investment model](PR42V_INVESTMENT.md) compares five fixed shares of one organic intake. A plan that breaches a constraint retains its physical quantities and the first shortfall for each failed limit. Its costs and ranking stay blank. If all plans fail, investigate the shortfalls first.
2. Compare base cost with cost after a cut to the positive electricity export price. Imported electricity keeps its base price. For each plan subtract the best feasible cost in each market, then take the larger difference. The plan with the smallest such difference minimizes worst regret. The gap measures how far the next feasible plan is behind on that criterion. With fewer than two feasible plans there is no gap.
3. Inspect the assumed cut, 0 and 100 percent, and the two nearby cuts 0.1 percentage point away, bounded to that range. Duplicate cuts appear once. Only prices change. No probabilities are assigned. In the 2031–2040 teaching city, 75% digestion costs least at the base price and 0% after an 80% cut. The 25% option minimizes worst regret by just EUR 155.06 over 0%. At 80.1% the least-regret choice becomes 0%. The 100% plan exceeds the initial budget by EUR 50,000. Extending to 20 years rules out every plan.
4. Trace the highlighted share through the [physical study](PR42U_FEED_SPLIT.md). Read the flow diagram with the balance tables. Added water enters separately. Produced compost can differ from sales. Net electricity subtracts auxiliary and blower demand. Check differences against the 0% plan for the same year. Discount annual costs to the starting year in constant EUR and add installation cost once. Rounded rows can differ slightly from displayed totals.
5. Review the methods, units, sources and missing evidence before sharing. The exercise uses scenario assumptions. Site measurements, contract prices, renewal, retirement, later capacity needs and external validation require separate review. The model screens a limited set of fixed shares. It cannot establish a full lifecycle optimum or certify compliance.

## Choose what to share

| Output | Contents |
| --- | --- |
| HTML | Offline executive summary, price comparison, flow diagram, annual accounts, assumptions and methods. Use the browser's Print command and Save as PDF on A4. Long tables can span pages. |
| XLSX | Eight worksheets with numeric values, assumptions, constraints, comparisons, selected balances and sources. Cells contain calculated values. Change assumptions in the Studio and regenerate. |
| CSV | One annual row per plan and year with stable column identifiers, units, provenance and empty fields for unavailable results. Import as comma-delimited UTF-8 with a decimal point. |
| Reproduction ZIP | With explicit consent, the three reports, `project.oecity`, `investment.json` and `manifest.json`. The city includes its private history. The ZIP is unencrypted. Transfer only to an authorized reviewer. |

Individual reports can contain project text. Review them before distribution. The PDF is a printout and is outside the reproducible ZIP. A changed city or assumption requires a fresh calculation.

## Verify a received package

On a second installation of the same version, keep the original ZIP intact. If necessary, open its `project.oecity` as a separate city copy and approve it. In **Compare investments**, use **Verify a report ZIP** with the original file (up to 24 MiB). The Studio checks membership and file digests, opens the recorded city in an isolated workspace, recalculates from the settings and compares all six files byte for byte. It never executes the supplied HTML or workbook. It also checks that the active project's input basis matches. Only the settings and selected share transfer. Calculate again to see the result.

The report signature identifies the numerical study, sources, sensitivity and selected share across display languages. The recovery hash identifies the exact saved city bytes. A successful replay confirms internal consistency for this version. It cannot authenticate the author or verify real-world inputs.

## Reproduce the checks from source

Run from the repository root in a POSIX shell with the Studio Python environment active, Node and a Chromium browser available. Use an empty sibling directory for evidence. The module path passed to the browser must be absolute.

```sh
mkdir ../checks
npm --prefix apps/web ci
npm --prefix apps/web run build
python -B tools/science/studio/municipal_audit.py --out ../checks/municipal-audit.json
node apps/web/build/buyerModule.mjs ../checks/modules
node tools/science/studio/verify_municipal.mjs "$(command -v python)" ../checks/municipal-browser "$PWD/../checks/modules"
```

Compare both report signatures. Inspect the downloads, A4 print and three localized screenshots. The audit covers independent cost, mass, energy, price and file checks, including modified evidence. The browser exercises project recovery, stale results, keyboard navigation, responsive tables and offline use.
