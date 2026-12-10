"""Pin LF-normalized source bytes of thermal models and bounded replay."""
from pathlib import Path
import hashlib
ROOT=Path(__file__).resolve().parents[2]
FILES=('packages/core/src/thermalConversion.ts','packages/core/src/thermalRecord.ts','packages/core/src/adRecord.ts','packages/python/src/openenviro/thermal_conversion.py','packages/python/src/openenviro/thermal_record.py','packages/python/src/openenviro/ad_record.py','packages/python/src/openenviro/errors.py')


def fingerprint():
    h=hashlib.sha256()
    for name in sorted(FILES):
        h.update(name.encode('utf-8')+b'\0'+hashlib.sha256((ROOT/name).read_bytes().replace(b'\r\n',b'\n')).digest())
    return 'sha256:'+h.hexdigest()


def verify():
    value=fingerprint()
    if (ROOT/'packages/core/src/thermalIdentity.ts').read_text(encoding='utf-8').strip()!=f"export const THERMAL_SOURCE_FINGERPRINT='{value}';" or (ROOT/'packages/python/src/openenviro/thermal_identity.py').read_text(encoding='utf-8').strip()!=f"THERMAL_SOURCE_FINGERPRINT='{value}'":
        raise ValueError('thermal source fingerprint mismatch')
    return value


if __name__=='__main__':print(verify())
