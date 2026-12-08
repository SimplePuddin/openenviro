import type { ExpertStatus } from '../../../../packages/core/src/syntheticExpertDefaults'
import { useOpenEnviroLanguage } from '../i18n/languageStore'

const copy={
  en:{SYNTHETIC:'Synthetic local teaching scenario. Planning inputs are assumptions, not city measurements or regional defaults.',HISTORICAL_REFERENCE:'Historical reference inputs. Original numerical values retained; source and reuse permissions require review.',EDITED_ASSUMPTIONS:'Edited local assumptions. User changes are not independently verified.',linked:'Linked quantities use the selected upstream scenario. Local chemistry, equipment and operating assumptions keep their own source.'},
  tr:{SYNTHETIC:'Sentetik yerel eğitim senaryosu. Planlama girdileri varsayımdır; şehir ölçümü veya bölgesel varsayılan değildir.',HISTORICAL_REFERENCE:'Tarihsel referans girdileri. Özgün sayılar korundu; kaynak ve yeniden kullanım izinleri inceleme gerektirir.',EDITED_ASSUMPTIONS:'Düzenlenmiş yerel varsayımlar. Kullanıcı değişiklikleri bağımsız doğrulanmamıştır.',linked:'Bağlı büyüklükler seçilen üst senaryodan gelir. Yerel kimya, ekipman ve işletme varsayımları kendi kaynağını korur.'},
  de:{SYNTHETIC:'Synthetisches lokales Lernbeispiel. Planungseingaben sind Annahmen, keine Stadtmessungen oder regionalen Standardwerte.',HISTORICAL_REFERENCE:'Historische Referenzeingaben. Originalwerte bleiben erhalten; Quellen und Nutzungsrechte müssen geprüft werden.',EDITED_ASSUMPTIONS:'Bearbeitete lokale Annahmen. Änderungen wurden nicht unabhängig geprüft.',linked:'Verknüpfte Größen stammen aus dem gewählten vorgelagerten Szenario. Lokale Chemie, Geräte und Betriebsannahmen behalten ihre eigene Quelle.'}
}
export default function ExpertProvenance({id,basis,linked=false}:{id:string;basis:{status:ExpertStatus};linked?:boolean}) {
  const t=copy[useOpenEnviroLanguage()]
  return <div className="formula-note" data-oe-expert-provenance={id} data-status={basis.status}><p>{t[basis.status]}</p>{linked&&<p>{t.linked}</p>}</div>
}
