/** Explicit teaching case. Nothing in this file is used as a default for a user's city. */
import {teachingProjectDraft} from '../../../packages/core/src/projectTemplateBase.ts'
import {projectDocumentFromDraft} from '../../../packages/core/src/projectSchema.ts'

export function networkExample(id){
  const draft=teachingProjectDraft({label:'100 t/day',population:100000,rate:1,growth:0,
    recycling:.2,compost:.3,reject:.06},id)
  draft.parameters.designYear.value=2031
  const site=(share,capacity,km,pick)=>({share,capacity,km,days:'365',fee:'10',onward:'5',
    mode:pick?'sort':'transfer',yield:pick})
  const routing={version:1,kind:'synthetic',source:'Synthetic A/B/C · 50/30/20',priceYear:'2031',
    freight:'0.1',rate:'20',days:'365',capacity:'80',
    sites:[site('50','60','10','40'),site('30','40','20','20'),site('20','20','30','')]}
  const flow={version:1,kind:'synthetic',source:'Synthetic · 60/40',gate:'A',speed:'4',hours:'10',
    availability:'100',receiver:'Mill 01',limit:'6570',purity:'90',distance:'25',fee:'4',
    target:'0',excess:'common',bypass:'common',reject:'common',parts:[
      {name:'Fibre',share:'60',water:'20',pick:'80',C:'40',H:'6',O:'35',N:'1',P:'0.5',S:'0.5',bio:'50'},
      {name:'Organics',share:'40',water:'50',pick:'10',C:'45',H:'6',O:'38',N:'3',P:'0.5',S:'0.5',bio:'75'}]}
  const tail={version:1,kind:'synthetic',source:'Synthetic · 2031',receiver:'Organics 02',
    gate:'A',names:flow.parts.map(c=>c.name),allowed:[false,true],excess:'0',reject:'100',bypass:'50',
    fallback:'common',spill:'common',start:'2031',end:'2050',days:'300',capacity:'15',moisture:'60',
    minCN:'10',maxCN:'30',distance:'30',fee:'12',specific:'20',tariff:'0.15',density:'0.8',
    cover:'10',reserve:'10',space:'500000',water:{area:'10000',rain:'800',evap:'300',runoff:'25',
      external:'0',initial:'0',storage:'500',drain:'50',collection:'90',capacity:'6',days:'300',
      recovery:'80',cod:'1000',removal:'90',transfer:'50',specific:'2',tariff:'0.15',fee:'3'}}
  return {doc:projectDocumentFromDraft(draft),facility:null,routing,flow,tail}
}
