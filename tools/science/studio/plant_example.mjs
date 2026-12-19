/** Stand-alone teaching project. All downstream numbers are synthetic. */
import {networkExample} from './network_example.mjs'

export function compostExample(id){
  const base=networkExample(id)
  const plant={version:1,kind:'synthetic',source:'Synthetic · 2031',receiver:base.tail.receiver,gate:base.tail.gate,
    loss:'40',moisture:'40',screen:'10',density:'0.5',active:'30',cure:'20',reduction:'50',support:'25',
    base:'4',top:'2',height:'2',length:'50',aisle:'3',end:'5',land:'3000',oxygen:'23.15',airDensity:'1.2',
    factor:'2',hours:'12',fan:'4000',specific:'0.4',storage:'100',outlet:'common',distance:'20',waterRate:'2',
    buyer:{name:'Grower 03',source:'Synthetic pickup · 2031',start:'2031',end:'2050',capacity:'2200',price:'20',quality:true}}
  return {...base,plant}
}
