
# OpenEnviro

[![CI/CD](https://github.com/SimplePuddin/openenviro/actions/workflows/ci.yml/badge.svg)](https://github.com/SimplePuddin/openenviro/actions)
![Version](https://img.shields.io/badge/version-0.1.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)

**[Live Demo](https://simplepuddin.github.io/openenviro/)**


Open-source environmental engineering simulation
and education platform.

OpenEnviro helps students, educators and developers
explore environmental engineering calculations
through interactive, browser-based simulations.

The project aims to make engineering models
accessible, transparent and reproducible.

## Current features

- Arithmetic and geometric population projections
- Custom city scenarios and interactive charts
- Municipal solid waste generation
- Recycling, composting and landfill allocation
- Physical waste characterization
- Moisture and dry matter calculations
- Elemental composition (C, H, O, N, S, P)
- Carbon-to-nitrogen mass ratios
- Molar analysis and normalized elemental formulas
- Scenario-based biodegradability analysis

All calculations run locally in the browser.
No account, database or external API is required.

## Getting started

Requirements:

- Node.js 24
- npm
- Git

Clone the repository:

```bash
git clone https://github.com/SimplePuddin/openenviro.git
cd openenviro
```

Install dependencies:

```bash
npm --prefix apps/web ci
```

Start the development server:

```bash
npm --prefix apps/web run dev
```

Open the local URL displayed in the terminal.

## Testing

Run the scientific calculation tests:

```bash
node --test "packages/core/tests/*.test.ts"
```

Check code quality:

```bash
npm --prefix apps/web run lint
```

Build the production application:

```bash
npm --prefix apps/web run build
```

The current development milestone includes
56 automated calculation tests.

## Project structure

```text
openenviro/
├── apps/
│   └── web/
│       └── src/
│           └── components/
├── packages/
│   └── core/
│       ├── src/
│       └── tests/
├── LICENSE
└── README.md
```

The scientific calculation engine is separated
from the React user interface.

## Engineering models

### Population projection

Arithmetic growth:

P = P0 + K * t

Geometric growth:

P = P0 * (1 + r)^t

Growth parameters are estimated from two
historical population observations.

### Waste generation

Q = P * q / 1000

Where:

- Q: waste generation (tonnes/day)
- P: population (persons)
- q: waste generation rate (kg/person/day)

### Waste allocation

Recycling is calculated as a fraction of total waste.

Composting is calculated as a fraction of residual
waste after recycling.

The remaining waste is assigned to landfill.

### Physical characterization

Component mass = Total waste * Component fraction

Water mass = Component mass * Moisture fraction

Dry mass = Component mass - Water mass

Moisture fractions use the wet-mass basis.

### Elemental composition

Element mass = Dry mass * Element mass fraction

Element amount = Element mass * 1000 / Atomic mass

Uncharacterized dry matter is retained in the
mass balance.

### Biodegradability

Biodegradable dry mass =
Dry mass * Biodegradable fraction

Biodegradability fractions are user-defined
scenario assumptions rather than kinetic rates.

## Example scenario

OpenEnviro includes an illustrative municipal
solid waste engineering case study inspired
by Sakarya, Türkiye.

For 1,000 tonnes/day of raw waste, the default
physical composition produces approximately:

| Parameter | Result |
|---|---:|
| Water | 438 t/day |
| Dry matter | 562 t/day |
| Carbon | 245.25 t/day |
| Nitrogen | 6.13 t/day |
| C/N mass ratio | 40.01 |
| Biodegradable dry matter | 190 t/day |

The historical population inputs and default
material properties are case-study inputs
and have not been independently validated.

The preset waste-generation population and
the two-point geometric population projection
are separate scenarios and may differ.

## Scientific limitations

- Population projections are mathematical scenarios,
  not guaranteed demographic forecasts.
- Waste allocation currently represents an idealized
  distribution without process rejects or losses.
- Raw waste characterization does not automatically
  represent compost or landfill feedstock composition.
- Biodegradability assumptions do not directly
  predict methane production or compost yield.
- Automated tests verify implemented calculations,
  not the suitability of models for a particular site.

OpenEnviro is intended for education and
preliminary engineering exploration.

It is not a substitute for laboratory measurements,
professional engineering design or regulatory review.

## Roadmap

- [x] Population projection
- [x] Waste generation
- [x] Waste allocation
- [x] Physical characterization
- [x] Elemental composition
- [x] Biodegradability
- [ ] Collection and transportation
- [ ] Composting facility design
- [ ] Sanitary landfill design
- [ ] Landfill gas and methane models
- [ ] CSV and Excel integration
- [ ] Python calculation library
- [ ] Interactive engineering lessons
- [ ] Turkish language support

## Contributing

Contributions are welcome, including:

- Scientific model verification
- Engineering test cases
- Documentation improvements
- Bug reports
- Accessibility improvements
- Educational examples

Please open an issue before proposing major
architectural changes.

## License

MIT License. See the LICENSE file for details.

<!-- OE_M19_M20_BATCH -->
## Data Studio, accessibility and offline use

- Historical population CSV/XLSX import with validation and preview.
- Scenario CSV, JSON, static XLSX and recalculable formula workbook exports; HTML and native print/PDF reports.
- English, Turkish and German UI, localized engineering decimal inputs and chart data tables.
- Production builds include an installable web manifest and a content-verified, versioned offline shell. Visit the live application online once, wait until offline files are ready, then use it without a connection. Browser storage can be evicted; keep important scenario backups.
- The web application stores scenarios locally; the service worker caches only published build assets, not user files or private data.
- Run `node tools/verify_web_release.mjs` after a production build for the automated Chromium/Edge browser gate (requires a locally installed browser).

See `docs/M19_M20_ACCESSIBILITY_OFFLINE.md` for scope and limitations. The application remains an alpha educational and screening tool, not a professional design approval.

<!-- OE_SDK_QUALITY_M21_M28 -->
## Integrated Alpha and SDK readiness

The current development line includes the integrated city workspace, fleet, compost, landfill, gas/energy/climate models, Engineering Academy, scenario management, CSV/XLSX population import, formula workbooks, HTML reports and native PDF printing. The web application supports English, Turkish and German interfaces, keyboard accessibility improvements and an offline PWA after a successful initial load. These capabilities are subject to the alpha model limitations.

- [SDK usage and local package candidates](docs/SDK_USAGE.md)
- [Scientific, packaging and CI quality gate](docs/M21_M28_SDK_QUALITY.md)
- [Data Studio verification](docs/M18_08_DATA_STUDIO_RELEASE.md)
- [Accessibility and offline development](docs/M19_M20_ACCESSIBILITY_OFFLINE.md)

Run the documented regression and package gates to obtain current test counts. Numerical parity, conservation checks, software tests and offline verification are not equivalent to independent scientific field validation, professional design certification or full accessibility compliance. npm/PyPI distribution availability must be confirmed separately.
