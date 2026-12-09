"""Pin the WtE calculation/record sources including shared bounded parser policy."""
from pathlib import Path
import hashlib
ROOT=Path(__file__).resolve().parents[2]
FILES=('packages/core/src/wasteToEnergy.ts','packages/core/src/wteRecord.ts','packages/core/src/adRecord.ts','packages/python/src/openenviro/waste_to_energy.py','packages/python/src/openenviro/wte_record.py','packages/python/src/openenviro/ad_record.py')
def fingerprint():
    h=hashlib.sha256()
    for name in sorted(FILES):
        h.update(name.encode('utf-8')+b'\0'+hashlib.sha256((ROOT/name).read_bytes().replace(b'\r\n',b'\n')).digest())
    return 'sha256:'+h.hexdigest()
if __name__=='__main__':
    v=fingerprint();print(v)
    assert (ROOT/'packages/core/src/wteIdentity.ts').read_text(encoding='utf-8').strip()==f"export const WTE_SOURCE_FINGERPRINT='{v}';"
    assert (ROOT/'packages/python/src/openenviro/wte_identity.py').read_text(encoding='utf-8').strip()==f"WTE_SOURCE_FINGERPRINT='{v}'"
