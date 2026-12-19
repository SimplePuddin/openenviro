"""Check two pinned local EPA downloads as data. Never execute a workbook or a formula."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

V303 = (720634, 'ab2978cff2663e4245abd405ca2b94cffffaf30dbd64d4ff03a5cc4429d3b4d6')
V31_ZIP = (5145863, 'd38ba7efd0a10b68d41c407778282a0adf5f65ec5fd6e201c19c10b381ec2891')
V31 = (5554655, '3561ef685fa7c3324a0e2d772f4bd1ea99489b1ed44b66fc04d3f358bdfb6103')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verified(stream, pin, label):
    size, digest = pin
    data = stream.read(size + 1)
    require(len(data) == size and hashlib.sha256(data).hexdigest() == digest,
            f'{label} differs from the reviewed EPA download. Check the version and hash.')
    return data


def column(number):
    name = ''
    while number > 0:
        number, index = divmod(number - 1, 26)
        name = chr(65 + index) + name
    return name


def worksheet(book, name):
    workbook = ET.fromstring(book.read('xl/workbook.xml'))
    rels = ET.fromstring(book.read('xl/_rels/workbook.xml.rels'))
    ids = {item.get('Id'): item.get('Target') for item in rels}
    sheet = workbook.find(f'.//{{*}}sheet[@name="{name}"]')
    require(sheet is not None, f'Missing sheet {name}')
    target = ids[sheet.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']]
    root = ET.fromstring(book.read('xl/' + target))
    return {cell.attrib['r']: cell for cell in root.iterfind('.//{*}c')}


def check_grid(cells):
    """Compare each shared formula at its anchor row after checking the member range."""
    masters = {}
    for addr, cell in cells.items():
        node = cell.find('{*}f')
        if node is not None and node.get('t') == 'shared' and node.text:
            masters[node.attrib['si']] = (addr, node)

    def formula(col, row):
        addr = col + str(row)
        node = cells[addr].find('{*}f')
        require(node is not None, f'Missing formula at {addr}')
        if node.text:
            return node.text, row
        anchor, master = masters[node.attrib['si']]
        interval = re.fullmatch(fr'{col}(\d+):{col}(\d+)', master.attrib['ref'])
        require(interval and anchor == col + interval[1]
                and int(interval[1]) <= row <= int(interval[2]), f'Shared range at {addr}')
        return master.text, int(interval[1])

    for addr, value in [('G10', '0.05'), ('G11', '170'), ('E23', '0'), ('M24', '0')]:
        require(cells[addr].findtext('{*}v') == value, f'Unexpected saved value at {addr}')

    count = 0
    outputs = []
    for i in range(80):
        age, mass, gas = [column(c + i * 3) for c in (11, 12, 13)]
        outputs.append(gas)
        for row in range(24 + i, 164):
            a = age + str(row)
            require(cells[a].findtext('{*}v') == str(row - 24 - i), f'Unexpected saved age at {a}')
            mass_link, _ = formula(mass, row)
            require(mass_link == f'$E${23 + i}', f'Unexpected intake at {mass}{row}')
            generation, base = formula(gas, row)
            # Ten equal weights, zero-based tenth-year offsets, same k and L0.
            terms = []
            for j in range(10):
                t = f'({age}{base}+0.{j})' if j else f'{age}{base}'
                terms.append(f'$G$10*$G$11*{mass}{base}*(EXP(-($G$10*{t})))')
            require(generation == 'SUM(' + ','.join(terms) + ')/10', f'Unexpected grid at {gas}{row}')
            count += 1
    for row in range(24, 164):
        total, base = formula('J', row)
        expected = '+'.join(c + str(base) for c in outputs)
        require(total == '(' + expected + ')', f'Unexpected annual sum at J{row}')
    return dict(contributions=count, annual_sums=140, offsets_in_tenths=list(range(10)))


def audit(v303, v31_zip):
    with v303.open('rb') as source:
        legacy = verified(source, V303, '3.03 XLSM')
    with v31_zip.open('rb') as source:
        archive = verified(source, V31_ZIP, '3.1 ZIP')
    with ZipFile(io.BytesIO(archive)) as bundle:
        with bundle.open('LandGEM-v3.1.xlsm') as source:
            current = verified(source, V31, '3.1 XLSM')

    with ZipFile(io.BytesIO(legacy)) as old, ZipFile(io.BytesIO(current)) as new:
        grid303 = check_grid(worksheet(old, 'METHANE'))
        grid31 = check_grid(worksheet(new, 'A5-METHANE'))
        inventory = worksheet(new, 'B5-METHANE')
        # Inventory is a different pathway. Identify the first decay and mass steps only.
        for addr, tokens in [('H24', ('DOC*DOCF',)), ('I25', ('J24', '1-EXP(-k)')),
                             ('K25', ('ROUND(', 'I25*FRACB*MCF*16/12', ',0)'))]:
            expression = inventory[addr].findtext('{*}f')
            require(expression and all(t in expression for t in tokens), f'Inventory mismatch at {addr}')
    return dict(scope='STATIC_XML_ONLY', workbook_execution='NOT_PERFORMED',
                reference='OPEN_REFERENCE_DISCREPANCY', v302='NOT_INSPECTED',
                xlsm_sha256={'3.03': V303[1], '3.1': V31[1]}, zip_sha256=V31_ZIP[1],
                methane_303=grid303, nsps_31=grid31, inventory_31='DOC_MASS_STEPS_IDENTIFIED')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--v303', type=Path, required=True, help='Original 3.03 XLSM')
    parser.add_argument('--v31-zip', type=Path, required=True, help='Original 3.1 download ZIP')
    args = parser.parse_args()
    try:
        result = audit(args.v303, args.v31_zip)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
