"""Local GIS checks and two explicitly scoped observations. No data fetch on project open."""
from math import asin,cos,radians,sin,sqrt
from bounds import fields,need,num,ROOT,sha
from verify_defra_source import extract_pinned,verify_extract_bytes,WORKBOOK_PATH,EXTRACT_PATH


def reference():
    """Re-read the actual ODS. Reconcile separately by reporting population."""
    wb=ROOT/WORKBOOK_PATH
    need(wb.stat().st_size<=3*1024*1024,'workbook')
    data=extract_pinned(wb.read_bytes())
    verify_extract_bytes(data,(ROOT/EXTRACT_PATH).read_bytes())
    mt=data['allLocalAuthorityManaged']['tonnes']
    household=data['household']['tonnes']
    source=data['source']
    return dict(sourceId=source['id'],sha256=source['workbookSha256'],url=source['workbookUrl'],
        licence=source['licence'],credit=source['attribution'],scope=data['identity'],
        method='WasteDataFlow administrative reporting, as published',unit='t/financial year',
        accessed=source['accessed'],sourceVersion=source['released'],reliability='published rounded totals',
        applicability='authority only, not generated MSW or a city model calibration',
        cells=data['allLocalAuthorityManaged']['cells'],managed=mt,
        householdSeparate=household,reportedManagedDailyMean=mt['total']/365,
        transformation='reported total / 365 days in FY ending March 2025. Exclude intermediate inputs.',
        conflictingTonnes=data['checks']['terminalCategoriesMinusPublishedTotalTonnes'],
        householdLandfill=household['landfilled'],autoImport=False)


def world_bank(response, indicator, country, year, licence, accessed):
    """Parse one Indicators v2 country-year response. Aggregates must be excluded upstream."""
    need(type(response) is list and len(response)==2 and type(response[1]) is list and
         len(response[1])==1 and response[0].get('pages')==1,'one country, year and page required')
    need(country in ('TUR','DEU','GBR') and indicator=='SP.POP.TOTL','country/indicator allowlist')
    r=response[1][0]
    need(licence=='CC-BY-4.0' and accessed and r['indicator']['id']==indicator
         and r['countryiso3code']==country and r['date']==str(year),'metadata')
    return dict(sourceId='WDI/'+indicator,sha256=sha(response),geography=country,scale='country',
                value=None if r['value'] is None else num(r['value']),unit='people',year=year,
                method='WDI population estimate',licence=licence,accessed=accessed,
                sourceVersion=response[0]['lastupdated'],reliability='source estimate',
                applicability='national context only',transformation='identity',autoImport=False)


def point(p):
    need(type(p) is list and len(p)==2,'GeoJSON position')
    return num(p[0],-180,180),num(p[1],-90,90)


def arc(p,q):
    """Spherical great-circle km. Never an economic road input."""
    a,b=map(radians,point(p))
    c,d=map(radians,point(q))
    h=sin((d-b)/2)**2+cos(b)*cos(d)*sin((c-a)/2)**2
    return 12742*asin(sqrt(max(0,min(1,h))))


def geography(network,g):
    fields(g,'scope sources sites disposal exclusion maxAirKm roadBasis')
    need(g['scope']=='synthetic' and g['roadBasis']=='declared loaded km','distance provenance')
    need(set(g['sources'])=={s['id'] for s in network['loads']} and
         set(g['sites'])=={f['site'] for f in network['options']},'location coverage')
    need(set(g['disposal'])==set(g['sites']),'second leg coverage')
    for km in g['disposal'].values():num(km,0,2000,'residue loaded km')
    features=[]
    def add(kind,coord,**properties):
        features.append(dict(type='Feature',properties=properties,geometry=dict(type=kind,coordinates=coord)))
    for key,pts in [('service',g['sources']),('site',g['sites'])]:
        for name,xy in pts.items():
            point(xy)
            add('Point',xy,role=key,id=name)
    banned=set()
    for a,b,c,d in g['exclusion']:
        point([a,b]); point([c,d])
        need(a<c and b<d,'non-wrapping box required')
        add('Polygon',[[[a,b],[c,b],[c,d],[a,d],[a,b]]],role='closed exclusion')
        banned.update(k for k,(x,y) in g['sites'].items() if a<=x<=c and b<=y<=d)
    paths=set()
    for src in network['loads']:
        p=g['sources'][src['id']]
        for f in network['options']:
            q=g['sites'][f['site']]
            dist=arc(p,q)
            km=src['km'][f['id']]
            valid=(km is not None and f['site'] not in banned and
                   dist<=num(g['maxAirKm'],0,20000) and src['material'] in f['accepts'])
            if valid:
                need(km>=dist*.99,'implausible declared km')
                paths.add((src['id'],f['id']))
            add('LineString',[p,q],origin=src['id'],option=f['id'],eligible=valid,
                role='schematic connection only',greatCircleKm=dist,declaredLoadedKm=km)
    return paths,dict(type='FeatureCollection',features=features)
