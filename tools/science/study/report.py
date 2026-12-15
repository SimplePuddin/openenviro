"""Pure formatter for a freshly issued result. No solver, project import or text model."""
import csv
import base64
from html import escape
from math import fsum
from pathlib import Path
import os
import hashlib
from bounds import need,sha,encode

def fmt(x,dec=1):
    if x is None:return '—'
    return format(x,f',.{dec}f').translate(str.maketrans('.,',',.'))


def title(v):
    return ' + '.join(v)


def verified(r,issued):
    need(r.get('projectWritten') is False and sha(r)==issued and r['status']=='PREVIEW' and sha(r['source'])==r['binding'],'unissued record')
    need(r['schema']=='oe-science-result/1' and r['plans'] and
         r['source']['inputs']=={k:sha(v) for k,v in r['files'].items()},'study changed')
    for p in r['plans']:
        need(sha([r['binding'],{k:v for k,v in p.items() if k!='preview'}])==p['preview'] and
             any(x['status']=='OPTIMAL' and x['plan']['id']==p['id'] and
                 x['plan']['metrics']==p['audit']['metrics'] for x in r['optimization']),'changed plan')
    for t,item in zip(r['tasks'],[[r['context']['first'],r['context']['rows']],r['years'],r['optimization'],
                                 r['plans'],r['risk'],r['changes']],strict=True):
        need(t['output']==sha(item),'receipt changed')


def series(r):
    yield ['plan','year','people','input_t','bales_t','stored_t','freight_t_km','trips_day',
           'grid_kWh','CHP_kWh','withdrawn_m3','collected_m3','CH4_generated_m3','CH4_emitted_kg',
           'operation_kgCO2e','opex_EUR','renewal_EUR','salvage_EUR','power_EUR','bales_EUR','PV_cost_EUR']
    for i,p in enumerate(r['plans'],1):
        w=p['physical']
        for a,l,h,city in zip(p['audit']['annual'],w['annual'],w['hydrology']['rows'],r['context']['rows'],strict=True):
            yield [i,a['year'],city['population'],a['inletT'],a['product'],a['stored'],a['freight'],
                   sum(x['required_trips'] for x in l['inbound']+l['residueTransfers']),
                   a['gridKWh'],a['CHPkWh'],a['water'],h['collected_m3'],a['gasM3'],a['CH4kg'],
                   a['climate'],a['opex'],a['renewal'],a['salvage'],a['energySales'],a['fibreSales'],a['discountedCost']]


def table(headers,rows):
    def row(tag,values):
        return '<tr>'+''.join('<'+tag+'>'+escape(str(x))+'</'+tag+'>' for x in values)+'</tr>'
    return '<div class="scroll"><table><thead>'+row('th',headers)+'</thead><tbody>'+''.join(
        row('td',v) for v in rows)+'</tbody></table></div>'


def curves(plans):
    values=[[g['generatedM3']/1e6 for g in p['physical']['gas']] for p in plans]
    years=[g['year'] for g in plans[0]['physical']['gas']]
    top=max(map(max,values)) or 1
    def x(i):return 50+550*i/(len(years)-1)
    def y(v):return 144-117*v/top
    svg=['<svg viewBox="0 0 650 180" role="img" aria-label="Planlara göre yıllık metan üretimi, milyon metreküp">']
    for v in [0,top/2,top]:
        svg.append(f'<path d="M50 {y(v)} H600" stroke="#ccd9dc"/><text x="4" y="{y(v)+3}">{fmt(v,2)}</text>')
    for i in sorted({0,len(plans[0]['audit']['annual'])-1,len(years)-1}):
        svg.append(f'<text x="{x(i)}" y="165" text-anchor="middle">{years[i]}</text>')
    for i,vals in enumerate(values):
        points=' '.join(f'{x(j):.2f},{y(v):.2f}' for j,v in enumerate(vals))
        color=['#16635b','#3555aa','#ae501e','#793e87'][i%4]
        dash=['none','7 3','3 3','8 3 2 3'][i%4]
        svg.append(f'<polyline fill="none" stroke="{color}" stroke-dasharray="{dash}" stroke-width="2.4" points="{points}"><title>P{i+1}</title></polyline>')
    return ''.join(svg)+'</svg>'


STYLE="""@page{size:A4;margin:15mm}*{box-sizing:border-box}body{margin:0;background:#eff4f4;color:#182d3c;font:14px/1.52 Arial,sans-serif}
section{max-width:830px;margin:20px auto;background:white;padding:44px 48px}
header,footer{display:flex;justify-content:space-between;align-items:center;gap:10px;color:#135c55;font-size:11px;font-weight:bold;letter-spacing:1px}
header{border-bottom:2px solid;padding-bottom:10px}footer{margin-top:24px;padding-top:10px;border-top:1px solid #9ab1b1}
h1{font-size:30px;line-height:1.15;letter-spacing:-.8px;margin:24px 0 12px}h2{font-size:16px;margin:20px 0 5px}
p{margin:7px 0 12px}.note{padding:11px 15px;background:#e7f3ed;border-left:3px solid #14716c}
strong{color:#125e58}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;text-align:right;font-variant-numeric:tabular-nums;font-size:12px}
th,td{padding:7px 6px;border-bottom:1px solid #dae4e5}th{color:#47616b;background:#eef3f5}th:first-child,td:first-child{text-align:left}
code{font-size:11px;overflow-wrap:anywhere}svg{display:block;width:100%;max-height:206px}text{font:12px Arial;fill:#445d67}
small{display:block;color:#3d5665}.warn{color:#884016}li{margin:6px 0}ol{padding-left:22px}
@media(max-width:650px){section{padding:19px;margin:8px 0}h1{font-size:25px}}
@media print{body{font-size:12px;background:white;-webkit-print-color-adjust:exact}section{margin:0;padding:0;break-after:page;max-width:none}section:last-child{break-after:auto}table{font-size:11px}.scroll{overflow:visible}tr,svg,footer{break-inside:avoid}h1{font-size:26px}}"""


def html(r):
    src=r['source']
    brief=r['files']['brief.json']
    c=brief['confirmed']
    site=r['files']['site.json']
    n=r['files']['network.json']['network']
    prices=r['files']['network.json']['prices']
    plans=r['plans']
    risk=r['risk']
    year=r['years'][0]['year']
    end=r['years'][-1]['year']
    def page(i,label,content):
        return f"""<section><header><b>OPENENVIRO &nbsp; / &nbsp; BİLİMSEL İNCELEME</b><span>{i:02} · {label}</span></header>
        {content}<footer><span>SENTETİK ÖN FİZİBİLİTE &nbsp; · &nbsp; r{src['revision']}</span>
        <code>{r['binding'][:20]}</code></footer></section>"""
    def planrows():
        for i,p in enumerate(plans,1):
            a=p['audit'];m=a['metrics']
            yield [f'P{i} · '+title(p['built']),fmt(m['npc']/1e6,3),fmt(m['climate']/1e6,2),
                   fmt(a['levelizedEURperT'],2),fmt(a['recoveryFraction']*100),fmt(m['net']/1e6)]
    def flows():
        for i,p in enumerate(plans,1):
            a=p['audit'];w=p['physical']
            yield [f'P{i}',fmt(a['totalT'],0),fmt(a['metrics']['product'],0),fmt(a['metrics']['stored'],0),
                   fmt(w['annual'][-1]['occupiedM3'],0),fmt(w['hydrology']['totals']['collected_m3'],0),
                   fmt(w['collectedLoads']['totals']['pollutants'][0]['load_kg'],0)]
    def econ():
        for i,p in enumerate(plans,1):
            a=p['audit']
            def total(k):return fsum(x[k] for x in a['annual'])
            yield [f'P{i}']+[fmt(x/1e6,2) for x in (a['metrics']['capex'],a['metrics']['opex'],total('renewal'),
                total('fibreSales'),total('energySales'),total('salvage'),a['NPV'])]
    def ranges(values):
        return ' – '.join(fmt(x/1e6,2) for x in values) if values else '—'
    win=risk['minimax']
    message=('En düşük azami pişmanlık <strong>'+escape(title(win['build']))+'</strong> seçeneğinde. '+
        'En büyük kayıp '+fmt(win['worst']/1e6,2)+' milyon avro.') if win else 'Eksik sonuç veya uygulanamazlık nedeniyle seçim yapılmadı.'
    delta=r['changes'][-1]['delta']
    ids=zip(brief['goals'],[r['units'][k] for k in brief['goals']])
    goals=' / '.join(k+' ('+v+')' for k,v in ids)
    annual=r['years']
    text=page(1,'KARAR',f"""<h1>Atık yönetiminde tesis seçimi<br>{year}–{end}</h1>
    <p>{escape(brief['text'])}</p>
    <p class="note">Baz yıl nüfusu <strong>{fmt(c['basePopulation'],0)}</strong>. Günde kişi başına {fmt(c['baseWasteRate'],2)} kg ile ilk yıl
    <strong>{fmt(annual[0]['daily'])} t/gün</strong>, son yıl <strong>{fmt(annual[-1]['daily'])} t/gün</strong> yaş atık oluşuyor.
    Tesis, fiyat, bileşim ve coğrafya girdileri sentetik varsayımlardır. Şehir arşivindeki mevcut tahsisler değişmez; yalnız oluşan toplam yaş atık yeniden senaryolaştırılır.</p>
    <h2>Örneklenen kararlar</h2>
    {table(['Plan · kurulu seçenekler','M€ NPC','kt CO₂e','€/t¹','Balya %','Net GWh'],planrows())}
    <small>¹ Net bugünkü maliyet / iskonto edilmiş giriş kütlesi. Net enerji, kojenerasyon çıkışı eksi şebeke alımıdır.
    Balya oranı ayrıştırılan paydır. Nihai geri dönüşüm doğrulanmadı.</small>
    <p>Son satırın ilk satıra göre farkı <strong>{fmt(delta['npc']/1e6,3)} M€</strong> ve
    <strong>{fmt(delta['climate']/1e6,2)} kt CO₂e</strong>. İki amacı tek bir ağırlıkla birleştirmedik.</p>
    <h2>Yatırım ve işletme hesabı · milyon {year} avrosu</h2>
    {table(['Plan','Yatırım','İşletme','Yenileme','Balya geliri','Elektrik','Kalıntı','NPV'],econ())}
    <small>Yenileme {prices['renewalYear']}. yıl sonunda yapılır. Son sütun dışında toplamlar iskontosuzdur. NPV = −NPC.</small>
    <h2>Karar sınırı</h2>
    <p>Yatırım bütçesi {fmt(n['capexLimit']/1e6)} M€. Her sahaya en fazla bir teknoloji kurulur. Seçenek adları giriş dosyasındaki kimliklerdir. Kurulum ile yıllık kullanım ayrı kaydedilir.</p>
    <p class="warn">İklim göstergesi kısmi envantere dayanır. Gaz modeliyle yayımlanmış örnekler arasındaki fark açık. Bu sonuçlar saha tasarımı, yatırım kararı veya mevzuata uygunluk belgesi için yeterli değildir.</p>""")
    text+=page(2,'FİZİKSEL SINIR',f"""<h1>Atık, gaz ve suyun izlediği yol</h1>
    <p>Her yıl oluşan yaş atık bir kez tahsis edilir. Ayrıştırma kapısından balya olarak çıkan lif sistemden ayrılır.
    Doğrudan depolanan atık ve retler ortak hücreye girer. Rakamlar işletme dönemi toplamlarıdır.</p>
    {table(['Plan','Giriş t','Balya t','Depo t','Hacim m³','Sızıntı¹ m³','Cl⁻ kg'],flows())}
    <small>¹ Toplanan sızıntı suyu. Giriş = balya + depoya giden yaş kütle. Sütunlar ayrı yuvarlanır.</small>
    <h2>Üretilen metan · milyon m³/yıl</h2>{curves(plans)}
    <small>Çizgi sırası {', '.join('P'+str(i+1)+' '+['yeşil düz','mavi kesik','turuncu kısa kesik','mor karma'][i%4] for i in range(len(plans)))}.
    Nakliye ve tesis giderleri {end} sonunda biter. Metan {plans[0]['audit']['climateEndYear']} sonuna kadar izlenir.</small>
    <h2>Hangi akımlar denetlendi?</h2>
    <p>Hücre hacmi = yaş ton × (1 + örtü payı) / yoğunluk. Ayrılan lifin metan potansiyeli depoya girmez. Her yılın kalıntıları sonraki yıldan
    başlayarak on alt dönemde birinci dereceden bozunur. Üretilen metan oksitlenen, yakılan ve atmosfere bırakılan kısımlara ayrılır.</p>
    <p>Yıllık yağış {fmt(site['water']['rainMm'],0)} mm. Yıl sonu eşdeğer yüzey alanı, birikimli dolu hacmin {fmt(site['water']['depthM'])} m derinliğe bölümüdür.
    Su girdisi yalnızca yağış. Klorür yükü = toplanan m³ × {fmt(site['water']['chlorideMgL'])} mg/L ÷ 1.000. Atığın iç nemi bu sınırın dışında izlenir.</p>
    <p class="note">Bölgelere ait yüklü mesafeler açık varsayımdır. Taşıma seferleri hat bazında yukarı yuvarlanır. Maliyet ve emisyon için yüklü ton-km kullanılır. Boş dönüşe ayrıca ton-km yazılmaz.</p>""")
    text+=page(3,'BELİRSİZLİK',f"""<h1>Hangi yatırım daha istikrarlı?</h1>
    <p>{len(risk['cases'])} koşulda yatırımı sabit tutup yıllık yönlendirmeyi yeniden çözdük. Her koşulun maliyetinden, aynı koşulu baştan bilen yatırımcının optimum maliyetini çıkardık.</p>
    {table(['Yatırım','Eşleşen','NPC aralığı M€','İklim aralığı kt','En büyük kayıp M€'],[[title(p['build']),p['paired'],ranges(p['npc']),ranges(p['climate']),fmt(None if p['worst'] is None else p['worst']/1e6,2)] for p in risk['policies']])}
    <p class="note">{message} Bu karşılaştırmada işletme kararları yalnızca maliyet için yeniden çözülür. Aralıklar sınanan koşulları gösterir. Olasılık atamadık.</p>
    <h2>İlk yatırım kararının hassasiyeti</h2>
    {table(['Tek değişiklik','Δ NPC M€','Δ iklim kt','Kayıp M€','Değişim gerekli'],[[p['name'],fmt(p['signedNPC']/1e6,3),fmt(p['signedClimate']/1e6,2),fmt(p['regret']/1e6,3),'Evet' if p['switchRequired'] else 'Hayır'] for p in risk['screening']])}
    <small>Referans, temel koşuldaki en düşük maliyetli yatırımdır. fibre balya fiyatını, grid elektrik alımını, gate depolama ücretini, slow ve fast bozunma hızını değiştirir. Katsayılar shocks.json içindedir.</small>
    <h2>Hesabı yeniden çalıştırma</h2>
    <p>Amaç çifti <code>{escape(goals)}</code>. HiGHS için SciPy {escape(src['versions']['scipy'])} kullanıldı. Her kısıt eşiği ayrı çözülür.
    Reel iskonto %{fmt(100*n['realDiscount'])}. NPC = ilk yatırım + Σ (işletme + yenileme − gelir − kalıntı)ₜ / (1 + oran)ᵗ.</p>
    <p>Fonksiyonel birim bir yaş ton atık. İklim = tesis CO₂ + taşıma ve elektrik CO₂e + atmosfere salınan biyojenik CH₄ × {fmt(n['ch4Factor'])}.
    IPCC AR6 WGI düzeltmesi, Tablo 7.15. Alt ürün ikame kredisi, yatırım envanteri ve biyojenik CO₂ dahil edilmedi.</p>
    <small>Proje <code>{escape(src['project'])}</code> · {escape(src['versions']['algorithms'])} · Kaynaklar ve yıllık hesaplar study-results.json içinde. Girdi özeti<br><code>{r['binding']}</code><br>
    <code>python -B tools/science/study/run.py --archive ../study/baseline.openenviro --inputs ../study/inputs --out ../replay</code></small>""")
    return """<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>OpenEnviro · Tesis seçimi</title><style>"""+STYLE+'</style><body>'+text+'</body></html>'


def export(r,out,issued,pdf=False,excel=False):
    verified(r,issued)
    out=Path(out)
    out.mkdir(exist_ok=False,parents=True)
    data=out/'inputs'
    data.mkdir()
    for name in ('brief.json','network.json','site.json','shocks.json'):
        (data/name).write_bytes(encode(r['files'][name]))
    (out/'study-results.json').write_bytes(encode(r))
    (out/'sites.geojson').write_bytes(encode(r['geographic']))
    (out/'baseline.openenviro').write_bytes(base64.b64decode(r['context']['archive'],validate=True))
    (out/'review.html').write_bytes(html(r).encode('utf8'))
    with (out/'annual.csv').open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows(series(r))
    if excel:
        from openpyxl import Workbook
        wb=Workbook()
        sheet=wb.active
        sheet.title='Operating years'
        for row in series(r):sheet.append(row)
        sheet.freeze_panes='C2'
        sheet.auto_filter.ref=sheet.dimensions
        totals=wb.create_sheet('Lifetime')
        totals.append(['plan',*r['units'],'postClosureCH4_kg','EUR_per_t'])
        for i,p in enumerate(r['plans'],1):
            a=p['audit']
            totals.append([i,*[a['metrics'][k] for k in r['units']],a['postClosureCH4kg'],a['levelizedEURperT']])
        for ws in wb.worksheets:
            for col in ws.columns:ws.column_dimensions[col[0].column_letter].width=22
        wb.save(out/'annual.xlsx')
    if pdf:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as factory:
            browser=factory.chromium.launch(executable_path=os.environ.get('OE_CHROMIUM') or None)
            page=browser.new_page(java_script_enabled=False,offline=True)
            page.set_content(html(r))
            page.pdf(path=out/'review.pdf',prefer_css_page_size=True,print_background=True,tagged=True)
            browser.close()
    (out/'SHA256SUMS').write_bytes(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+
        p.relative_to(out).as_posix()+'\n' for p in sorted(out.rglob('*')) if p.is_file()).encode('ascii'))
