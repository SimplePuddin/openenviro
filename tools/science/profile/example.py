"""Explicit synthetic bridge fixture, not a real city or verified market data."""
from bridge import capture,template,run,encode


def fixture():
    from study_host import example_context
    ctx=example_context()
    raw=dict(directCapacity='380',sortCapacity='240',directCapital='1000',sortCapital='4300000',directFixed='1000',sortFixed='165000',directVariable='23',sortVariable='30',directKm='22',sortKm='8',freight='0.14',yield_='35',price='78',budget='18500000',landfill='360',years='25',discount='4')
    raw['yield']=raw.pop('yield_')
    p=encode(dict(schemaVersion=1,base=ctx['document'],draft=dict(kind='synthetic',source='PR42B synthetic Studio transport fixture',raw=raw)))
    c=capture(p);r=template(c)
    r.update(acknowledged=True,source='Explicit synthetic PR42B fixture, not field data',priceMultiplier=1,priceBasisNote='Synthetic constant price index of one; no empirical rebasing',costBasisNote='Replace bundled variable costs with explicitly separate process and storage fees',directProcessEURt=0,sortProcessEURt=10,storedEURt=23)
    # Fixture uses declared synthetic loaded distances from the profile. Physical site/price/stress assumptions come from reviewed teaching inputs.
    return p,encode(r),c


if __name__=='__main__':
    import argparse
    from pathlib import Path
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path,required=True);a=parser.parse_args();p,r,c=fixture();out,b=run(p,r,a.out,c['archive']);print(out,b['studyStatus']);assert b['studyStatus']=='PREVIEW'
