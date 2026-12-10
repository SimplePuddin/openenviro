/** Presentation-only navigation; no engineering model or scenario state. */
export type WorkspaceLanguage = 'en' | 'tr' | 'de'
export type WorkspaceGroup = 'workspace' | 'models' | 'learning'
type Translation = Record<WorkspaceLanguage, string>
export type WorkspaceIcon = 'overview' | 'scenario' | 'library' | 'population' | 'waste' | 'composition' | 'fleet' | 'compost' | 'landfill' | 'gas' | 'water' | 'mrf' | 'ad' | 'academy'
type Item = { id: string; group: WorkspaceGroup; icon: WorkspaceIcon; target: string; connectedTarget?: string; title: Translation; keywords: string }
const items: readonly Item[] = [
  { id:'overview', group:'workspace', icon:'overview', target:'city-dashboard', title:{en:'Overview',tr:'Genel bakış',de:'Übersicht'},keywords:'dashboard summary kpi city stadt şehir özet' },
  { id:'scenario', group:'workspace', icon:'scenario', target:'city-scenario', title:{en:'City scenario',tr:'Şehir senaryosu',de:'Stadtszenario'},keywords:'edit apply settings draft inputs parametre ayar bearbeiten eingaben' },
  { id:'library', group:'workspace', icon:'library', target:'scenario-manager', title:{en:'Scenario library',tr:'Senaryo kütüphanesi',de:'Szenariobibliothek'},keywords:'saved backup import export json kayıt yedek speichern' },
  { id:'population', group:'models', icon:'population', target:'population-lab', connectedTarget:'city-population-lab', title:{en:'Population',tr:'Nüfus',de:'Bevölkerung'},keywords:'projection forecast arithmetic geometric csv xlsx excel nüfus tahmin bevölkerungsprognose' },
  { id:'waste', group:'models', icon:'waste', target:'waste-lab', connectedTarget:'city-waste-lab', title:{en:'Waste flows',tr:'Atık akışları',de:'Abfallströme'},keywords:'generation allocation recycling diversion geri dönüşüm abfall mengen' },
  { id:'composition', group:'models', icon:'composition', target:'waste-characterization', title:{en:'Waste composition',tr:'Atık bileşimi',de:'Abfallzusammensetzung'},keywords:'characterization materials fractions bileşim karakterizasyon stoffe' },
  { id:'fleet', group:'models', icon:'fleet', target:'fleet-lab', title:{en:'Collection & fleet',tr:'Toplama ve filo',de:'Sammlung & Fuhrpark'},keywords:'transport transfer hcs scs vehicle economics araç taşıma fahrzeug' },
  { id:'compost', group:'models', icon:'compost', target:'compost-lab', title:{en:'Compost',tr:'Kompost',de:'Kompost'},keywords:'aeration moisture recipe windrow nem havalandırma feuchte' },
  { id:'landfill', group:'models', icon:'landfill', target:'landfill-lab', title:{en:'Landfill design',tr:'Depolama sahası',de:'Deponieplanung'},keywords:'capacity geometry phases sizing kapasite geometri deponie volumen' },
  { id:'gas', group:'models', icon:'gas', target:'gas-lab', title:{en:'Gas, energy & climate',tr:'Gaz, enerji ve iklim',de:'Gas, Energie & Klima'},keywords:'methane buswell fod emissions electricity heat co2 metan elektrik ısı methan strom wärme' },
  { id:'mrf', group:'models', icon:'mrf', target:'mrf-lab', title:{en:'Material recovery (MRF)',tr:'Malzeme geri kazanımı (MRF)',de:'Materialrückgewinnung (MRF)'},keywords:'separation sorting purity reject bypass revenue capacity ayrıştırma saflık kapasite gelir sortierung reinheit' },
  { id:'ad', group:'models', icon:'ad', target:'ad-lab', title:{en:'Anaerobic digestion (AD)',tr:'Anaerobik çürütme (AD)',de:'Anaerobe Vergärung (AD)'},keywords:'biogas digestate hrt olr biogaz anaerobik gärrest vergärung' },
  { id:'wte', group:'models', icon:'gas', target:'wte-lab', title:{en:'Waste to energy (WtE)',tr:'Atıktan enerji (WtE)',de:'Abfallenergie (WtE)'},keywords:'incineration yakma verbrennung thermal pyrolysis piroliz pyrolyse gasification gazifikasyon vergasung'},
  { id:'water', group:'models', icon:'water', target:'water-lab', title:{en:'Water & leachate',tr:'Su ve sızıntı suyu',de:'Wasser & Sickerwasser'},keywords:'water balance runoff precipitation leachate treatment su yağış arıtma sızıntı wasserbilanz niederschlag behandlung' },
  { id:'academy', group:'learning', icon:'academy', target:'engineering-academy', title:{en:'Engineering Academy',tr:'Mühendislik Akademisi',de:'Ingenieurakademie'},keywords:'learn missions education training course eğitim görev lernen' },
]
export const workspaceGroups: readonly WorkspaceGroup[] = ['workspace','models','learning']
export const workspaceCopy = {
  en:{navigation:'Workspace navigation', menu:'Workspace menu', search:'Find a tool', clear:'Clear search', empty:'No matching tools', results:'Matching tools', workspace:'Workspace',models:'Engineering models',learning:'Learning',connected:'Connected city',independent:'Independent labs', mode:'Active model mode', eyebrow:'OPEN SCIENCE / ENGINEERING WORKSPACE', heading:'Environmental engineering, in one workspace.', subheading:'Explore city-scale scenarios, design waste infrastructure and understand environmental trade-offs.', overview:'Open city overview', modelsAction:'Explore engineering labs', learningAction:'Engineering Academy', tools:'Engineering toolkit', brand:'Environmental engineering', version:'Alpha preview', back:'Back to top'},
  tr:{navigation:'Çalışma alanı navigasyonu',menu:'Çalışma alanı menüsü',search:'Araç bul',clear:'Aramayı temizle',empty:'Eşleşen araç yok',results:'Eşleşen araçlar',workspace:'Çalışma alanı',models:'Mühendislik modelleri',learning:'Öğrenme',connected:'Bağlı şehir',independent:'Bağımsız laboratuvarlar',mode:'Etkin model modu',eyebrow:'AÇIK BİLİM / MÜHENDİSLİK ÇALIŞMA ALANI',heading:'Çevre mühendisliği, tek çalışma alanında.',subheading:'Şehir ölçeğinde senaryoları keşfedin, atık altyapısını tasarlayın ve çevresel dengeleri anlayın.',overview:'Şehir özetini aç',modelsAction:'Mühendislik laboratuvarları',learningAction:'Mühendislik Akademisi',tools:'Mühendislik araçları',brand:'Çevre mühendisliği',version:'Alfa önizleme',back:'Başa dön'},
  de:{navigation:'Arbeitsbereich-Navigation',menu:'Arbeitsbereich-Menü',search:'Werkzeug finden',clear:'Suche löschen',empty:'Keine passenden Werkzeuge',results:'Passende Werkzeuge',workspace:'Arbeitsbereich',models:'Ingenieurmodelle',learning:'Lernen',connected:'Vernetzte Stadt',independent:'Unabhängige Labore',mode:'Aktiver Modellmodus',eyebrow:'OFFENE WISSENSCHAFT / INGENIEURARBEITSPLATZ',heading:'Umwelttechnik an einem Arbeitsplatz.',subheading:'Erkunden Sie Stadtszenarien, planen Sie Abfallinfrastruktur und verstehen Sie Umweltkonflikte.',overview:'Stadtübersicht öffnen',modelsAction:'Ingenieurlabore erkunden',learningAction:'Ingenieurakademie',tools:'Ingenieurwerkzeuge',brand:'Umwelttechnik',version:'Alpha-Vorschau',back:'Nach oben'},
} as const

export function normalizeWorkspaceSearch(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/ı/g,'i').replace(/ß/g,'ss').trim().replace(/\s+/g,' ')
}
export function workspaceLinks(language: WorkspaceLanguage, connected: boolean, query = '') {
  const tokens = normalizeWorkspaceSearch(query).split(' ').filter(Boolean)
  return items.filter(item => {
    const searchable = normalizeWorkspaceSearch(`${item.id} ${Object.values(item.title).join(' ')} ${item.keywords}`)
    return tokens.every(token => searchable.includes(token))
  }).map(item => ({id:item.id,group:item.group,icon:item.icon,title:item.title[language],href:'#'+(connected && item.connectedTarget ? item.connectedTarget : item.target)}))
}
export function activeWorkspaceLink(hash: string, connected: boolean): string | undefined {
  // An independent-mode deep link can still identify the corresponding connected lab.
  if(hash==='#thermal-lab')return 'wte'
  return items.find(item => hash === '#'+item.target || (item.connectedTarget && hash === '#'+item.connectedTarget))?.id
    ?? workspaceLinks('en',connected).find(item => item.href === hash)?.id
}
