import {solveGrid} from './grid.mjs'
self.onmessage=async({data:{digest,caseData,limits}})=>{
 try{self.postMessage({digest,result:await solveGrid(caseData,limits)})}
 catch(e){self.postMessage({digest,error:String(e.message)})}
}
