"""Routing CSV. Only the shared row carries the annual total, never a second feed."""
import csv
from hashlib import sha256
from io import StringIO

from routing_evidence import verify_routing


def export_csv(view, recovery):
    doc=view['doc']
    study=view['routeStudy']
    route=view['routing']
    out=StringIO(newline='')
    writer=csv.writer(out)
    writer.writerow(('year gate mode input_t_day required_t_open_day margin_t_open_day '
                     'product_t_day residue_t_day unresolved_t_day processing_eur haul_eur '
                     'disposal_eur total_eur status limits revision price_year recovery_sha256').split())
    checksum=sha256(recovery).hexdigest()
    for y in study['years']:
        tail=[y['status'],'|'.join(y['limits']),doc['revision'],route['priceYear'],checksum]
        for row,s in zip(y['sites'],route['sites'],strict=True):
            writer.writerow([y['year'],row['id'],s['mode'],row['input'],row['demand'],
                row['margin'],row['product'],row['residue'],row['unknown'],
                row['processing'],row['haul'],None,None,*tail])
        mode='known_disposal_only' if y['unknown'] else 'disposal'
        writer.writerow([y['year'],'common',mode,None,y['common']['demand'],
            y['common']['margin'],None,None,None,None,None,y['disposal'],y['total'],*tail])
    raw=out.getvalue().encode('ascii')
    verify_routing(recovery,raw)
    return raw
