"""Passive, self-contained field report. Reopening compares all bytes to a fresh rendering."""
from base64 import b64decode, b64encode
from html import escape
import re

from bounds import encode, need, parse
from folio import FACES, LIMIT, LANGS, SCHEMA


def surface(r):
    g,s=r['geometry'],r['settings']
    return [(i%3*g['dx'],i//3*g['dy'],float(z)) if z!='?' else None for i,z in enumerate(s['grid'])]


def diagram(r):
    """Orthographic isometric design prism and the south section, with equal axis scales."""
    g=r['geometry']
    x,y,z,n=g['length'],g['width'],g['height'],r['cells']
    floor=g['floor']
    top=floor+z
    pts=surface(r)
    labels=[]
    def poly(points,color,edge='#18564f',kind='polygon'):
        values=' '.join(f'{u:.5f},{v:.5f}' for u,v in points)
        labels.append(f'<{kind} points="{values}" stroke="{edge}" stroke-width="1.4" fill="{color}"/>')
    def text(u,v,label):
        labels.append(f'<text x="{u:.3f}" y="{v:.3f}" font-family="sans-serif" font-size="17" font-weight="600" text-anchor="middle" fill="#153f40">{label}</text>')
    a=0.8660254037844386
    unit=min(286/((x+y)*a),177/(z+(x+y)*.5))
    def point(u,v,w):
        return 166+(u-v-(x-y)/2)*a*unit,211-(w+(x+y-u-v)*.5)*unit
    for j in range(n):
        l=x*j/n
        b=x*(j+1)/n
        poly([point(l,y,0),point(b,y,0),point(b,y,z),point(l,y,z)],('#3b9082','#66ad9e')[j%2])
        poly([point(l,0,z),point(b,0,z),point(b,y,z),point(l,y,z)],('#c9e6d9','#a9d9ce')[j%2])
    poly([point(x,0,z),point(x,y,z),point(x,y,0),point(x,0,0)],'#1a635f')
    text(166,243,f'{x:g} × {y:g} × {z:.5g} m')
    lo=min([floor]+[v[2] for v in pts[:3] if v])
    hi=max([top]+[v[2] for v in pts[:3] if v])
    scale=min(304/x,170/max(.00001,hi-lo))
    def section(u,h):return 554+(u-x/2)*scale,207-(h-lo)*scale
    for j in range(n):
        u,v=x*j/n,x*(j+1)/n
        poly([section(u,floor),section(v,floor),section(v,top),section(u,top)],('#e3f2ee','#cce5df')[j%2])
        poly([section(u,top-r['cap']),section(v,top-r['cap'])],'none','#116259','polyline')
    for i in range(2):
        if pts[i] and pts[i+1]:
            poly([section(p[0],p[2]) for p in pts[i:i+2]],'none','#aa4d19','polyline')
    for t in pts[:3]:
        if t:
            u,v=section(t[0],t[2])
            labels.append(f'<circle cx="{u:.5f}" cy="{v:.5f}" r="3.4" fill="#aa4d19"/>')
    text(554,243,f'A – A′  ·  {floor:g} → {top:.6g} m')
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 736 264">'
            '<rect width="736" height="264" fill="#f4f8f6"/><path d="M354 24V240" stroke="#c4d8d3"/>'+
            ''.join(labels)+'</svg>')


def drawing(r):
    # Local coordinates. Section entities are in the vertical XZ plane, not paper units.
    g=r['geometry']
    x,y,z,n=g['length'],g['width'],g['floor'],r['cells']
    items=[]
    def row(*xs):items.extend(map(str,xs))
    def vertex(i,p):
        for j,v in enumerate(p,1):row(10*j+i,format(v,'.15g'))
    def segment(layer,a,b):
        row(0,'LINE',100,'AcDbEntity',8,layer,100,'AcDbLine')
        vertex(0,a);vertex(1,b)
    row(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,6,9,'$MEASUREMENT',70,1,0,'ENDSEC')
    layers=['0','PLAN','CELL','SECTION','CAP','GROUND']
    row(0,'SECTION',2,'TABLES',0,'TABLE',2,'LAYER',5,'2',330,'0',100,'AcDbSymbolTable',70,len(layers))
    for j,k in enumerate(layers):
        row(0,'LAYER',100,'AcDbSymbolTableRecord',100,'AcDbLayerTableRecord',2,k,70,0,62,j+1,6,'CONTINUOUS')
    row(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'ENTITIES')
    top=z+g['height']
    for side in (0,y):segment('PLAN',(0,side,z),(x,side,z))
    for j in range(n+1):
        u=x*j/n
        segment('PLAN' if j in (0,n) else 'CELL',(u,0,z),(u,y,z))
        segment('SECTION',(u,0,z),(u,0,top))
    segment('SECTION',(0,0,top),(x,0,top))
    segment('CAP',(0,0,top-r['cap']),(x,0,top-r['cap']))
    pts=surface(r)
    if not g['missing']:
        for a,b,c in FACES:
            row(0,'3DFACE',100,'AcDbEntity',8,'GROUND',100,'AcDbFace')
            for i,k in enumerate((a,b,c,c)):vertex(i,pts[k])
    row(0,'ENDSEC',0,'EOF')
    return ('\r\n'.join(items)+'\r\n').encode('ascii')


COLUMNS='year placed_t blocked_t local_t outside_t liner_m2 order_m2 waste_m3 daily_m3 capInstalled_m3 capReserved_m3 remaining_m3 designMargin_m3 drainage_m3 bypass_m3 power_kWh climate_kgCO2e addedClimate_kgCO2e service_EUR pv_EUR stressPV_EUR open_EUR closed_EUR'.split()


def annual(r):
    def value(v):return '' if v is None else format(v,'.15g')
    rows=[','.join(COLUMNS)]
    for y in r['years']:
        rows.append(','.join(value(y[k.split('_')[0]]) for k in COLUMNS))
    return ('\r\n'.join(rows)+'\r\n').encode('ascii')


def export(r,language,kind):
    need(r['canShare'],'folioRights')
    need(language in LANGS and kind in ('html','csv','dxf'),'folioFile')
    raw=annual(r) if kind=='csv' else drawing(r) if kind=='dxf' else document(r,language)
    need(0<len(raw)<=LIMIT,'folioFile')
    return raw


def unpack(raw):
    need(0<len(raw)<=LIMIT and raw.startswith(b'<!doctype html>'),'folioFile')
    marker,=re.findall(rb'<!--OE-CELL-1:([a-zA-Z0-9+/=]{1,16384})-->',raw)
    header=parse(b64decode(marker,validate=True),12288)
    need(set(header)=={'settings','lang','schema'} and header['schema']==SCHEMA and header['lang'] in LANGS,'folioFile')
    return header['settings'],header['lang']


STYLE="""
*{box-sizing:border-box}
:root{--ink:#112f36;--deep:#104a47;--line:#cbdad6;--light:#edf5f1;--muted:#425d63;--warm:#99431a}
body{background:#edf1ef;color:var(--ink);font:16px/1.5 system-ui,sans-serif;margin:0}
main{max-width:1120px;background:white;margin:0 auto;padding:0 clamp(16px,5vw,62px) 44px;overflow-wrap:anywhere}
header{border-top:7px solid var(--deep);padding:23px 0 20px}
.brand,nav,.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
.brand,.k,small{font-size:.83rem;font-weight:650;letter-spacing:.02em;color:var(--muted)}
.brand{padding-bottom:16px;border-bottom:1px solid var(--line)}
.brand b{font-size:1.25rem;letter-spacing:-.03em;color:var(--deep)}
h1,h2,h3,p,dl,figure{margin:0}h1{font:600 clamp(2.15rem,5vw,3.7rem)/1.12 Georgia,serif;letter-spacing:-.035em;margin:24px 0 8px}
h2{font-size:clamp(1.35rem,3.1vw,1.82rem);line-height:1.18;letter-spacing:-.024em;color:var(--deep)}
h2 span{font:600 .9rem ui-monospace,monospace;color:var(--warm);margin-right:15px}
h3{font-size:1.08rem;margin:14px 0 6px}p{max-width:87ch;margin:9px 0;color:var(--muted)}
nav{justify-content:flex-start;gap:6px 21px}a{display:inline-flex;min-height:44px;align-items:center;color:#135c57;text-underline-offset:4px;font-weight:650}
:focus-visible{outline:3px solid #ab4900;outline-offset:2px}
section{border-top:1px solid var(--line);padding:26px 0 28px;scroll-margin-top:15px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(195px,100%),1fr));gap:1px;background:var(--line);border:1px solid var(--line);margin:18px 0}
.tiles div{padding:15px;background:var(--light);min-width:0}
.tiles strong{display:block;font:650 clamp(1.17rem,2.6vw,1.6rem)/1.3 system-ui;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.note{border-left:4px solid #b35825;padding:8px 16px;color:#72310d;background:#fff6ec;margin:15px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(330px,100%),1fr));gap:12px 30px}
.grid>div{min-width:0}.pair{display:flex;justify-content:space-between;gap:15px;padding:8px 0;border-bottom:1px solid var(--line);align-items:baseline}
.pair strong{text-align:right;font-variant-numeric:tabular-nums}
figure{margin:16px 0}figure svg{display:block;width:100%}figcaption,footer{font-size:.9rem;color:var(--muted);margin:8px 0}
.scroll{max-width:100%;overflow:auto;margin:12px 0 18px;scrollbar-color:#437d75 #edf5f1}
table{width:100%;border-collapse:collapse;text-align:right;font-variant-numeric:tabular-nums;font-size:.9rem}
th,td{padding:8px 9px;border-bottom:1px solid var(--line);vertical-align:top}td{white-space:nowrap}
thead th{background:var(--deep);color:white;line-height:1.3;vertical-align:bottom}
th:first-child,.source td{text-align:left}.source td{white-space:normal;min-width:130px}
caption{text-align:left;font-size:1.02rem;font-weight:650;padding:4px 0 10px}
tr:nth-child(even){background:#f4f8f6}tr.pick{background:#f8edda;font-weight:bold}
code{display:block;background:#f1f5f4;font:13px/1.5 ui-monospace,monospace;padding:7px;white-space:normal}
.series{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(148px,100%),1fr));gap:14px;margin-top:16px}
.series figure{margin:0;padding:8px;border:1px solid var(--line)}.series b{font-variant-numeric:tabular-nums}
#skip{position:absolute;left:-9999px}#skip:focus{position:static}
@media(max-width:520px){.pair{flex-wrap:wrap;gap:2px 12px}.tiles{grid-template-columns:1fr}.tiles div{padding:11px}nav{gap:3px 13px}nav a{font-size:.91rem}th:first-child{position:sticky;left:0}tbody th{background:#eef5f3}}
@page{size:A4;margin:14mm 13mm}
@media print{
body{font-size:9pt;background:white}main{padding:0;max-width:none}nav,#skip,footer a{display:none}
header{padding:8px 0;border-top-width:3px}.brand{padding:0 0 5px}section{padding:11px 0}
h1{font-size:25pt;margin:10px 0 4px}h2{font-size:16pt}h3{font-size:10pt;margin:8px 0 2px}
p,figure,.tiles,.note{margin:6px 0}p{max-width:none}.pair{padding:3px 0}
.tiles{grid-template-columns:repeat(3,1fr)}.tiles div{padding:6px}.tiles strong{font-size:13pt}
.grid{grid-template-columns:1fr 1fr}.series{grid-template-columns:repeat(5,1fr);gap:6px}.series figure{padding:4px}
figure svg{max-height:54mm}figcaption,footer,code{font-size:8pt}code{padding:4px}
.scroll{overflow:visible;margin:6px 0}table{font-size:7.6pt;line-height:1.2}
td,th{padding:4px 3px}.source td{min-width:0}thead{display:table-header-group}
thead th{background:#e4efeb;color:#153f40}tbody th{position:static}caption{font-size:10pt}
h2,h3,caption,thead{break-after:avoid}tr,.pair,.tiles,figure,.note,.series{break-inside:avoid}
#geometry,#annual,#sources,.second{break-before:page}
}
"""


def document(r,language):
    need(language in LANGS and r['canShare'],'folioRights')
    def t(s):return s.split('|')[LANGS.index(language)]
    def esc(v):return escape(str(v),quote=True)
    def fmt(v,places=2,money=False):
        if v is None:return '—'
        if isinstance(v,str):return esc(v)
        if abs(v)<1e-9:v=0
        out=f'{v:,.{places}f}'.rstrip('0').rstrip('.') if places else f'{v:,.0f}'
        if money:out=f'{v:,.2f}'
        if v and out in ('0','-0'):out=f'{v:.3g}'
        return out if language=='en' else out.translate(str.maketrans(',.','.,'))
    def value(v,unit=''):return fmt(v,money=unit=='€')+(' '+unit if v is not None and unit else '')
    def pair(label,v):return f'<div class="pair"><span>{label}</span><strong>{v}</strong></div>'
    def tiles(items):
        return '<div class="tiles">'+''.join(f'<div><small>{k}</small><strong>{v}</strong></div>' for k,v in items)+'</div>'
    def table(caption,names,rows,cls=''):
        head=''.join(f'<th scope="col">{s}</th>' for s in names)
        line=[]
        for key,cols in rows:
            mark=' class="pick"' if str(key)==str(focus['year']) else ''
            line.append(f'<tr{mark}><th scope="row">{key}</th>'+''.join(f'<td>{v}</td>' for v in cols)+'</tr>')
        return (f'<div class="scroll {cls}" tabindex="0" role="region" aria-label="{caption}">'
                f'<table><caption>{caption}</caption><thead><tr>{head}</tr></thead><tbody>'+''.join(line)+'</tbody></table></div>')
    title=t('Site and investment report|Saha ve yatırım raporu|Standort und Investition')
    nav=[('decision',t('Decision|Karar|Entscheidung')),('geometry',t('Geometry|Geometri|Geometrie')),
         ('annual',t('Annual data|Yıllık veriler|Jahreswerte')),('sources',t('Sources|Kaynaklar|Quellen'))]
    def heading(i):
        k,v=nav[i]
        return f'<section id="{k}"><h2><span>0{i+1}</span>{v}</h2>'
    s,g,m,focus,years=r['settings'],r['geometry'],r['context'],r['focus'],r['years']
    label=t('Year|Yıl|Jahr')
    tag=str(focus['year'])
    window=str(r['first'])+'–'+str(r['last'])
    by_year=t('Year end|Yıl sonu|Jahresende')+' '+tag
    remaining=t('Free space|Boş hacim|Freiraum')
    total=t('Gross capacity|Brüt kapasite|Bruttovolumen')
    cover=t('Final cover|Son örtü|Endabdeckung')
    liner=t('Lined area|Kaplanan alan|Abgedichtete Fläche')
    water=t('Drainage|Drenaj|Dränage')
    power=t('Power delivered|Verilen elektrik|Stromabgabe')
    climate=t('Net climate impact|Net iklim etkisi|Klimawirkung, netto')
    cost=t('Base PV|Baz bugünkü değer|Barwert, Basis')
    local=t('Local|Yerel|Lokal')
    outside=t('External|Dış hizmet|Extern')
    yes=t('Roads open|Yollar açık|Ohne Sperrung')
    no=t('With closure|Kapanma halinde|Mit Sperrung')
    cut=t('Cut|Kazı|Abtrag')
    fill=t('Fill|Dolgu|Auftrag')
    source=t('Source|Kaynak|Quelle')
    data=dict(schema=SCHEMA,settings=s,lang=language)
    marker=b64encode(encode(data)).decode()
    output=['<!doctype html><html lang="'+language+'"><head><meta charset="utf-8">',
            """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">""",
            '<meta name="viewport" content="width=device-width,initial-scale=1">',
            '<title>'+title+' · '+esc(r['plan'])+' · OpenEnviro</title><style>'+STYLE+'</style></head><body>',
            '<!--OE-CELL-1:'+marker+'--><a id="skip" href="#decision">'+t('Skip to decision|Karara geç|Zur Entscheidung')+'</a>',
            '<main id="start"><header><div class="brand"><b>OpenEnviro</b><span>'+esc(m['region'])+' &nbsp; / &nbsp; '+window+
            ' &nbsp; / &nbsp; '+t('Screening|Ön inceleme|Vorprüfung')+'</span></div><h1>'+title+'</h1>']
    add=output.append
    add('<p>'+t('The geometry describes the approved landfill. The fleet comparison covers only diverted loads.|Geometri, onaylı depolama sahasına aittir. Filo karşılaştırması yalnızca başka tesise yönlendirilen yükleri kapsar.|Die Geometrie beschreibt die freigegebene Deponie. Der Flottenvergleich betrifft nur umgeleitete Mengen.')+'</p>')
    add('<nav>'+''.join(f'<a href="#{key}">{i+1:02} &nbsp;{name}</a>' for i,(key,name) in enumerate(nav))+'</nav></header>')
    add(heading(0))
    add(tiles([(t('Selected plan|Seçilen plan|Gewählter Plan'),esc(r['plan'])),
               (t('First diversion|İlk yönlendirme|Erste Umleitung'),str(r['yearBlocked'] or '—')),
               (remaining+' · '+tag,value(focus['remaining'],'m³'))]))
    goal=dict(regret=t('Lowest maximum regret|En düşük azami pişmanlık|Kleinstes maximales Bedauern'),
              base=t('Lowest base cost|En düşük baz maliyet|Niedrigste Basiskosten'),
              climate=t('Lowest additional emissions|En düşük ek emisyon|Niedrigste Zusatzemissionen'))
    add('<div class="grid"><div><h3>'+t('Investment|Yatırım|Investition')+' · '+window+'</h3>')
    for key,v in goal.items():add(pair(v,esc(r['alternatives'][key])+(' ✓' if key==r['goal'] else '')))
    add(pair(cost,value(r['costs']['base'],'€')))
    add(pair(t('Stress PV|Stres bugünkü değeri|Barwert, Stress'),value(r['costs']['stress'],'€')))
    add('</div><div><h3>'+t('Fleet costs|Filo giderleri|Flottenkosten')+' · '+window+'</h3>')
    for k,v in [('open',yes),('closed',no)]:
        a=r['scenarios'][k]
        add(pair(v,esc(a['site'])+' · '+value(a['total']['euros'],'€') if a['total'] else t('No ranking|Sıralama yok|Keine Rangfolge')))
    add(pair(t('Closed link and year|Kapanan yön ve yıl|Gesperrte Verbindung und Jahr'),esc(r['close'])+' · '+esc(r['since'])))
    add(pair(local+' · '+tag,value(focus['local'],'t')))
    add(pair(outside+' · '+tag,value(focus['outside'],'t')))
    add('</div></div>')
    add('<p class="note">'+t('Transport is included in service quotes. Do not add fleet costs or emissions to the investment. Fleet costs are undiscounted. Investment discount rate|Hizmet bedeli taşımayı içerir. Filo giderini ve emisyonunu yatırım hesabına ekleme. Filo giderine iskonto uygulanmadı. Yatırım iskonto oranı|Der Servicepreis enthält den Transport. Flottenkosten und Emissionen nicht zur Investition addieren. Die Flottenkosten sind nicht abgezinst. Diskontsatz der Investition')+
        ' · '+fmt(float(r['discount']))+' % · EUR '+str(m['priceYear'])+'</p>')
    add('<h3>'+t('Annual trends|Yıllık eğilimler|Jahresverlauf')+' · '+window+'</h3><div class="series">')
    for key,name,unit in [('placed',t('Landfilled|Depolanan|Abgelagert'),'t'),('power',power,'MWh'),
                          ('drainage',water,'m³'),('climate',climate,'t CO₂e'),('pv',cost,'€')]:
        vals=[y[key]/(1000 if key in ('power','climate') else 1) for y in years]
        lo,hi=min(0,min(vals)),max(0,max(vals))
        def pt(v):return 60-55*(v-lo)/(hi-lo or 1)
        path=' '.join(f'{4+152*j/max(1,len(vals)-1):.2f},{pt(v):.2f}' for j,v in enumerate(vals))
        index=focus['year']-r['first']
        add(f'<figure><small>{name}</small><svg aria-hidden="true" viewBox="0 0 160 66"><path d="M0 {pt(0):.2f}H160" stroke="#628886" stroke-dasharray="3 3"/>'
            f'<polyline points="{path}" fill="none" stroke="#12655d" stroke-width="2.4"/><circle cx="{4+152*index/max(1,len(vals)-1):.2f}" cy="{pt(vals[index]):.2f}" r="3.5" fill="#a74512"/></svg>'
            f'<figcaption>{tag}<br><b>{value(vals[index],unit)}</b></figcaption></figure>')
    add('</div><p>'+t('Each plot uses its own scale. The dashed line marks zero. Exact annual quantities are available in the tables and CSV.|Her grafik kendi ölçeğini kullanır. Kesikli çizgi sıfırı gösterir. Yıllık değerler tablolarda ve CSV dosyasındadır.|Jede Grafik hat eine eigene Skala. Die gestrichelte Linie markiert null. Jahreswerte stehen in Tabellen und CSV.')+'</p></section>')
    add(heading(1))
    add('<figure role="group" aria-label="'+nav[1][1]+'">'+diagram(r)+'<figcaption>'+
        t('Equal cells in the design envelope. A–A′ is the south section at y = 0. The orange ground profile uses the same scale on both axes.|Tasarım hacmi eşit hücrelere ayrılmıştır. A–A′ güney kesiti y = 0 üzerindedir. Turuncu arazi çizgisi iki eksende aynı ölçeği kullanır.|Gleiche Zellen im Entwurf. A–A′ ist der Südschnitt bei y = 0. Das orange Geländeprofil verwendet auf beiden Achsen denselben Maßstab.')+'</figcaption></figure>')
    add('<div class="grid"><div><h3>'+t('Design quantities|Tasarım miktarları|Planmengen')+'</h3>')
    add(pair(t('Length × width|Uzunluk × genişlik|Länge × Breite'),fmt(g['length'])+' × '+value(g['width'],'m')))
    add(pair(t('Floor area|Taban alanı|Grundfläche'),value(g['area'],'m²')))
    add(pair(t('Cells × area|Hücre × alan|Zellen × Fläche'),str(r['cells'])+' × '+value(g['cellArea'],'m²')))
    add(pair(t('Design height|Tasarım yüksekliği|Entwurfshöhe'),value(g['height'],'m')))
    add(pair(total,value(r['space'],'m³')))
    add(pair(cover,value(r['cap'],'m')))
    add('</div><div><h3>'+by_year+'</h3>')
    for key,name in [('waste',t('Compacted waste|Sıkıştırılmış atık|Verdichteter Abfall')),
                     ('daily',t('Daily cover|Günlük örtü|Tagesabdeckung')),('capInstalled',cover),
                     ('capReserved',t('Reserved cover|Ayrılan örtü|Reservierte Abdeckung')),
                     ('remaining',remaining),('designMargin',t('Design margin|Tasarım marjı|Planungsreserve'))]:
        add(pair(name,value(focus[key],'m³')))
    add('</div></div>')
    add('<p>'+t('Free space excludes reserved cover. The design margin also deducts the reserve against used waste and daily cover. A negative margin flags a shortfall.|Boş hacim, ayrılmış son örtüyü içermez. Tasarım marjında kullanılan atık ve günlük örtü hacmine göre ek rezerv düşülür. Negatif marj açık gösterir.|Der Freiraum schließt die reservierte Abdeckung aus. Die Planungsreserve berücksichtigt zusätzlich einen Anteil des belegten Volumens ohne Endabdeckung. Negative Werte melden ein Defizit.')+'</p>')
    add(pair(liner+' · '+tag,value(focus['liner'],'m²')))
    add(pair(t('Order including allowance|Pay dahil sipariş|Bestellmenge mit Zuschlag')+' · '+fmt(g['allowance'])+' %',value(focus['order'],'m²')))
    add('<div class="grid"><div>')
    add(table(t('Spot heights in metres|Nokta kotları, metre|Punkthöhen in Metern'),
        ['y / x']+[fmt(i*g['dx'],5) for i in range(3)],
        [(fmt(j*g['dy'],5),[fmt(float(v),5) if v!='?' else '—' for v in s['grid'][j*3:j*3+3]]) for j in (2,1,0)]))
    add('</div><div>')
    if g['earth']:
        add(table(t('Earthworks to base level|Taban kotuna göre hafriyat|Erdarbeiten bis zur Sohle'),
            ['Δz (m)',cut+' (m³)',fill+' (m³)'],[(fmt(z),[fmt(g['earth'][k][a]) for a in ('cut','fill')])
              for k,z in [('low',-float(s['error'])),('nominal',0),('high',float(s['error']))]]))
    else:
        add('<p class="note">'+t('Elevation data incomplete. Cut and fill withheld.|Kot verisi eksik. Kazı ve dolgu hesaplanmadı.|Höhen fehlen. Abtrag und Auftrag nicht berechnet.')+'</p>')
    add('</div></div>')
    add('<p>'+esc(s['datum'])+' · '+value(g['floor'],'m')+' · '+t('Local grid from the southwest. Each rectangle splits SW to NE. Heights vary linearly on eight triangles. Δz shifts the whole surface.|Yerel ağ güneybatıdan başlar. Dikdörtgenler güneybatıdan kuzeydoğuya bölünür. Kotlar sekiz üçgen üzerinde doğrusal değişir. Δz tüm yüzeyi kaydırır.|Lokales Netz ab Südwesten mit Diagonalen nach Nordosten. Lineare Höhen auf acht Dreiecken. Δz verschiebt die gesamte Oberfläche.')+'</p></section>')
    add(heading(2))
    add('<p>'+t('The highlighted year links the two ledgers. Liner and space refer to year end. Masses are annual.|İki tablo aynı yılı vurgular. Kaplama ve boş hacim yıl sonuna aittir. Kütleler yıllıktır.|Beide Tabellen markieren dasselbe Jahr. Abdichtung und Freiraum gelten zum Jahresende. Massen sind Jahreswerte.')+'</p>')
    def ledger(title,keys):
        add(table(title,[label]+[l for _,l in keys],[(str(y['year']),[fmt(y[k],money=k in ('pv','open','closed')) for k,_ in keys]) for y in years]))
    ledger(t('01 · Materials and space|01 · Malzeme ve hacim|01 · Material und Raum'),
           [('placed',t('Landfilled|Depolanan|Abgelagert')+' (t)'),('local',local+' (t)'),('outside',outside+' (t)'),
            ('liner',liner+' (m²)'),('remaining',remaining+' (m³)'),('drainage',water+' (m³)')])
    add('<div class="second"></div>')
    ledger(t('02 · Electricity, climate and cost|02 · Elektrik, iklim ve maliyet|02 · Strom, Klima und Kosten'),
        [('power',power+' (kWh)'),('climate',climate+' (kg CO₂e)'),('pv',cost+' (€)'),('open',yes+' (€)'),('closed',no+' (€)')])
    add('<p>'+t('Climate values use the life cycle inventory before the additional service. The two fleet columns use the lowest feasible period cost under each road scenario. A dash marks missing results.|İklim değerleri ek hizmet öncesi yaşam döngüsü envanterine aittir. Filo sütunları her yol senaryosunda dönem boyunca en düşük maliyetli uygun sahayı izler. Çizgi, sonucun bulunmadığını gösterir.|Klimawerte stammen aus der Bilanz vor dem Zusatzdienst. Die Flottenspalten zeigen je Straßenszenario den günstigsten zulässigen Standort über den Zeitraum. Ein Strich bedeutet fehlende Ergebnisse.')+'</p></section>')
    add(heading(3))
    add(table(t('Input register|Girdi kaydı|Eingaberegister'),[t('Model|Model|Modell'),source,t('Date|Tarih|Datum')],
          [(esc(v['schema']),[esc(v['source']),esc(v['date'])]) for v in r['sources']],'source'))
    add(pair(t('Survey origin|Kot kaynağı|Höhenquelle'),t('Synthetic|Sentetik|Synthetisch') if s['origin']=='synthetic' else t('Declared|Beyan|Angegeben')))
    add(pair(t('Road profile|Yol profili|Straßenprofil'),esc(m['credit'])+' · '+esc(m['licence'])+' · '+esc(m['provenance'])))
    add(pair(t('Data year / access|Veri yılı / erişim|Datenjahr / Zugriff'),str(m['dataYear'])+' / '+esc(m['accessed'])))
    add(pair(t('Climate boundary / allocation|İklim sınırı / tahsis|Klimagrenze / Zuordnung'),esc(r['boundary'])+' / '+esc(r['allocation'])))
    add('<h3>'+t('Calculation basis|Hesap dayanağı|Berechnungsgrundlage')+'</h3>')
    add('<p>'+t('Area = length × width. Height = gross volume / area. Free space = gross volume − compacted waste − daily cover − final cover installed and reserved. The ordering allowance affects the liner only.|Alan = uzunluk × genişlik. Yükseklik = brüt hacim / alan. Boş hacim = brüt hacim − sıkıştırılmış atık − günlük örtü − uygulanan ve ayrılan son örtü. Sipariş payı yalnızca taban kaplamasını etkiler.|Fläche = Länge × Breite. Höhe = Bruttovolumen / Fläche. Freiraum = Bruttovolumen − verdichteter Abfall − Tagesabdeckung − eingebaute und reservierte Endabdeckung. Der Bestellzuschlag gilt nur für die Abdichtung.')+'</p>')
    add('<p class="note">'+t('Screening only. No site suitability, ground stability, licensing or regulatory finding. Surface and liner estimates omit side slopes and construction details.|Yalnızca ön incelemedir. Saha uygunluğu, zemin güvenliği, izin veya mevzuat kararı vermez. Hesapta şevler ve imalat ayrıntıları yoktur.|Nur Vorprüfung. Keine Aussage zu Eignung, Standsicherheit, Genehmigung oder Rechtskonformität. Böschungen und Baudetails bleiben unberücksichtigt.')+'</p>')
    add('<p>'+t('Print on A4 or save as PDF. For a byte check, select this original HTML in the same approved study. Hashes do not verify the author.|A4 olarak yazdır veya PDF kaydet. Bayt denetimi için aynı onaylı çalışmada özgün HTML dosyasını seç. Özet değerleri yazarı doğrulamaz.|Auf A4 drucken oder als PDF speichern. Für den Bytevergleich die ursprüngliche HTML-Datei in derselben Studie auswählen. Prüfsummen bestätigen keine Urheberschaft.')+'</p>')
    for k,caption in [('basis',t('Linked inputs|Bağlı girdiler|Verknüpfte Eingaben')),('proof',title)]:
        add('<small>'+caption+' · SHA-256</small><code>'+r[k]+'</code>')
    add('</section><footer class="row"><b>OpenEnviro · '+SCHEMA+'</b><a href="#start">'+t('Back to top|Başa dön|Nach oben')+' ↑</a></footer></main></body></html>\n')
    return ''.join(output).encode()
