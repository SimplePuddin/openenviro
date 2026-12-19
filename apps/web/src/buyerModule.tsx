// React is mounted on demand into the existing local desk. The host retains the
// approved book, tickets, recovery bytes and transaction boundaries.
import {createRoot} from 'react-dom/client'
import BuyerImpact from './components/BuyerImpact'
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
