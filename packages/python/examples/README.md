# OpenEnviro scientific notebooks — M14.06

Six self-contained, executed Jupyter notebooks use the public OpenEnviro SDK
from M14.05 (0.1.0 development). They use the existing engines, not duplicate
numerical implementations. Each contains a reference calculation, plots,
interpretation, a short exercise and links to the local model documentation.
The saved outputs are reference examples for viewing on GitHub; rerun them
locally after changing inputs. Reference-specific assertions apply to the
unchanged baseline, not arbitrary modified scenarios.

## Windows / CMD: from the repository root

Assumes the SDK has already been installed with `pip install -e packages/python`
inside `packages/python/.venv`, as in M14.01. Do not reinstall into global Python.

1. Install optional notebook tools (internet access is required for downloads):

   ```cmd
   packages\python\.venv\Scripts\python.exe -m pip install -r packages/python/requirements-notebooks.txt
   ```

2. Register a kernel in the project environment (not system-wide):

   ```cmd
   packages\python\.venv\Scripts\python.exe -m ipykernel install --sys-prefix --name openenviro --display-name "Python (OpenEnviro)"
   ```

3. Verify all six notebooks in separate fresh kernels. No existing notebook
   is modified by the default check:

   ```cmd
   packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1406_notebooks.py
   ```

4. Start the local JupyterLab server:

   ```cmd
   packages\python\.venv\Scripts\python.exe -m jupyterlab --notebook-dir=packages/python/examples
   ```

   Open the browser tab it launches. If no tab opens, use the local URL with
   token printed by Jupyter in the terminal; do not share the token or expose
   the server publicly. Double-click `01_population_waste.ipynb`. Select the
   **Python (OpenEnviro)** kernel if requested. Use **Run > Run All Cells**
   to rerun every cell, or Shift+Enter to execute the selected cell and move
   to the next one. Ctrl+S saves the notebook. Stop JupyterLab using Ctrl+C
   in its terminal and confirm shutdown if prompted. Use another CMD terminal
   for SDK commands while the server is running.

## Notebook catalog

| File | Topics |
|---|---|
| `01_population_waste.ipynb` | Endpoint versus report-specific population, annual material balance |
| `02_fleet_engineering.ipynb` | HCS/SCS alternatives, transfer loads and distance sensitivity |
| `03_compost_facility.ipynb` | Moisture, C/N, oxygen, air volume, windrows, conditioning sensitivity |
| `04_landfill_engineering.ipynb` | Capacity, cover, reserve, phases and density sensitivity |
| `05_gas_energy_climate.ipynb` | 80-year gas series, energy recovery, flare-only comparison |
| `06_integrated_circular_city.ipynb` | Scenario comparison, 25-case sensitivity map, JSON round trip |

## macOS / Linux

Use the same commands with `packages/python/.venv/bin/python` in place of
`packages\python\.venv\Scripts\python.exe` (create the venv and install the
SDK first if needed).

## Maintenance and validation

The optional `verify_m1406_notebooks.py --write` command refreshes saved
outputs after all six complete. The verifier uses the invoking interpreter
for every fresh kernel and fails on an exception, a missing execution count,
or a missing figure output. It does not change the 261 standard-library SDK
tests or replace the earlier TypeScript/Python parity suite. No notebook
contacts external data services or writes persistent scenario files by default.
Notebook 06 uses a temporary folder for the JSON round trip. The example
requirements are version ranges; tested tool versions are in the validation
record. These are not fully locked scientific environments.

### Scope

Results are planning-level reference estimates. HCS and SCS are alternative
collection methods. Gas uses planned waste mass and does not enforce physical
site acceptance. The climate model is not a complete waste lifecycle or
certified carbon inventory. See the linked M14 scientific documents for model
units, assumptions and validation limits. A successful notebook run verifies
software execution, not independent scientific field calibration.
