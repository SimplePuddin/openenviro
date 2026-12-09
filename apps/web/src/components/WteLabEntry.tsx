import {useOpenEnviroLanguage} from '../i18n/languageStore'
import {workspaceLinks} from '../workspaceNavigation'
import {LazyLabEntry} from './AdLabEntry'
export default function WteLabEntry(){const lang=useOpenEnviroLanguage(),title=workspaceLinks(lang,false,'wte')[0].title;return <LazyLabEntry id="wte" heading={title} button={title+' →'} failure={lang==='tr'?'Yüklenemedi. Tekrar deneyin.':lang==='de'?'Laden fehlgeschlagen. Erneut versuchen.':'Could not load. Try again.'} load={()=>import('./WteLab')}/>}
