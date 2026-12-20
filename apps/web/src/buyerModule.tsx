// React is mounted on demand into the existing local desk. The host retains the
// approved book, tickets, recovery bytes and transaction boundaries.
import {createRoot} from 'react-dom/client'
import BuyerImpact from './components/BuyerImpact'
import type { MunicipalApi } from './components/Municipal'
import Investment from './components/Investment'
import type { CalculateInvestment } from './investmentContract'
import FeedSplit from './components/FeedSplit'
import type { CalculateSplit, SplitLanguage, SplitSite } from './splitContract'
import type {Impact} from './buyerContract'

export function mount(node:HTMLElement){
  const root=createRoot(node)
  return {
    render(data:Impact, lang:'en'|'tr'|'de'){
      root.render(<BuyerImpact key={data.id} data={data} lang={lang}/>)
    },
    dispose(){root.unmount()}
  }
}

export function mountSplit(node: HTMLElement) {
  const root = createRoot(node)
  return {
    render(data: SplitSite, lang: SplitLanguage, calculate: CalculateSplit) {
      root.render(<FeedSplit key={[data.id, data.revision, data.basis].join('/')} data={data} lang={lang} calculate={calculate} />)
    },
    dispose() { root.unmount() },
  }
}

export function mountInvestment(node: HTMLElement) {
  const root = createRoot(node)
  return {
    render(data: SplitSite, lang: SplitLanguage, calculate: CalculateInvestment, municipal: MunicipalApi) {
      root.render(<Investment municipal={municipal} key={[data.id, data.revision, data.basis].join('/')} data={data} lang={lang} calculate={calculate} />)
    },
    dispose() { root.unmount() },
  }
}
