"""Execute all six examples in fresh kernels using this exact interpreter.

Default: verify without touching tracked notebooks. --write refreshes their
outputs only after all six have executed successfully.
"""
from argparse import ArgumentParser
from pathlib import Path
import json
import sys
import tempfile


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='refresh notebook outputs after successful execution')
    args = parser.parse_args()
    try:
        import nbformat
        from nbclient import NotebookClient
        from jupyter_client import KernelManager
        from jupyter_client.kernelspec import KernelSpecManager
    except ImportError as exc:
        parser.exit(1, f'Missing notebook tools: {exc}. Install requirements-notebooks.txt first.\n')
    examples = Path(__file__).resolve().parent.parent / 'examples'
    names = ('01_population_waste', '02_fleet_engineering', '03_compost_facility',
             '04_landfill_engineering', '05_gas_energy_climate', '06_integrated_circular_city')
    completed = []
    code_count = 0
    figures = 0
    with tempfile.TemporaryDirectory(prefix='openenviro-kernel-') as folder:
        spec_dir = Path(folder) / 'openenviro-check'
        spec_dir.mkdir()
        (spec_dir / 'kernel.json').write_text(json.dumps({
            'argv': [sys.executable, '-m', 'ipykernel_launcher', '-f', '{connection_file}'],
            'display_name': 'OpenEnviro verification', 'language': 'python'
        }), encoding='utf-8')
        manager = KernelSpecManager(kernel_dirs=[folder])
        for name in names:
            path = examples / (name + '.ipynb')
            nb = nbformat.read(path, as_version=4)
            nbformat.validate(nb)
            for cell in nb.cells:
                if cell.cell_type == 'code':
                    cell.outputs = []
                    cell.execution_count = None
            km = KernelManager(kernel_name='openenviro-check', kernel_spec_manager=manager)
            NotebookClient(nb, km=km, timeout=180, allow_errors=False,
                           record_timing=False, resources={'metadata': {'path': str(examples)}}).execute()
            cells = [c for c in nb.cells if c.cell_type == 'code']
            if any(c.execution_count is None or any(o.output_type == 'error' for o in c.outputs) for c in cells):
                raise RuntimeError(f'Incomplete or failed execution: {name}')
            count = sum('image/png' in o.get('data', {}) for c in cells for o in c.outputs)
            if not count:
                raise RuntimeError(f'No rendered figures: {name}')
            figures += count
            code_count += len(cells)
            completed.append((path, nb))
            print(f'PASS {path.name}: {len(cells)} code cells, {count} figure outputs', flush=True)
    if args.write:
        for path, nb in completed:
            nbformat.validate(nb)
            nbformat.write(nb, path)
    print(f'M14.06 notebooks: {len(completed)}/6 passed; {code_count} code cells; {figures} figure outputs.')


if __name__ == '__main__':
    main()
