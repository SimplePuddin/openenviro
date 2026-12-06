# D10-D11: focused workspaces and material-flow exploration

## Navigation contract

- All labs is the compatibility default; Focused pages is an explicit, browser-local preference. Neither mode unmounts engineering or Academy components. Changing a view does not save a draft or change the calculation mode.
- Ten focused workspaces retain the eleven established sidebar destinations (City scenario and Scenario library share one editor workspace). The existing fragment URLs and browser history remain usable on GitHub Pages without server-side routing. Deep links for connected and independent population/waste resolve to the corresponding visible laboratory.
- The shared landfill design hook is still the single source of both landfill and gas input snapshots. Only the visible portion changes.
- The existing scenario and Academy storage schemas are unchanged. A view preference is stored separately. Draft preservation applies to navigation in the current session, not to page reloads.

## Scientific visualization

The material-flow explorer reads the applied city annual schedule, not independent laboratory inputs. It displays the eight existing daily mass fields (t/day). Ribbon widths are proportional to generated mass, with no minimum artificial width. Zero generation produces no ribbons or undefined percentages. The three exclusive destinations are recycling, net compost pathway, and landfill including rejects. Intermediate feed, residual and direct landfill are not added to the terminal total. The retained compost pathway is not finished compost product. The graph and accessible data table do not modify the design year or engineering parameters. Read-only selection of a historical or projected year uses the already calculated schedule. No external libraries, fonts, analytics, or network resources are added.

## Acceptance

The D04-D09 browser tests remain enabled. Additional tests verify visibility, retained drafts, mode-aware navigation, history, actual city mass conservation, nonzero rejects, theme/language/viewport fit, and offline preference restoration. The fresh disposable browser profile alone is used for mutation tests. The quality gate requires at least 1694 TypeScript tests, 49 browser checks with no responsive warnings, 261 Python source and installed tests, the existing numerical parity contract, and 20 production screenshots. The installer pins the exact D09 source commit and five blob IDs, checks the staged tree before and after the early project lint preflight and full quality gate, and pushes only that tested tree. It does not publish registries or create a release.

These tests are regression evidence, not independent engineering certification, a complete WCAG audit, or measured startup-performance improvement.

FIX 1: Fragment validation uses explicit UTF-16 code-unit checks for ASCII C0 and DEL, retaining rejection after URI decoding without an ESLint control-character regex. The exact existing lint script runs before the expensive full quality gate. No lint rule is suppressed.
