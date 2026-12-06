import {useEffect,useRef,useState,type MouseEvent} from 'react'
import {fragmentId,isPage,pageForFragment,pageTarget,workspaceMode,WORKSPACE_MODE_KEY,type PageId} from './focusedWorkspace'

function readMode(){try{return workspaceMode(window.localStorage.getItem(WORKSPACE_MODE_KEY))}catch{return false}}
function route(hash:string):PageId|undefined{
 const known=pageForFragment(hash);if(known)return known
 const id=fragmentId(hash),parent=id?document.getElementById(id)?.closest('[data-oe-page]'):null
 const candidate=parent?.getAttribute('data-oe-page');return isPage(candidate)?candidate:undefined
}
export function useWorkspaceView(connected:boolean){
 const [focused,setFocused]=useState(readMode)
 const [request,setRequest]=useState(()=>({page:pageForFragment(window.location.hash)??'overview' as PageId,hash:window.location.hash,move:false}))
 useEffect(()=>{
   const update=()=>{const hash=window.location.hash;setRequest({page:route(hash)??'overview',hash,move:true})}
   window.addEventListener('hashchange',update);window.addEventListener('popstate',update)
   return()=>{window.removeEventListener('hashchange',update);window.removeEventListener('popstate',update)}
 },[])
 const lastMove=useRef<typeof request|null>(null)
 useEffect(()=>{
   if(!focused||(!request.hash&&!request.move))return
   if(lastMove.current===request&&request.page!=='population'&&request.page!=='waste')return
   // The fragment target may be nested or hidden by the current connected/independent mode.
   let frame=0,tries=0
   const move=()=>{
      const id=fragmentId(request.hash),specific=id?document.getElementById(id):null
      const target=specific?.getClientRects().length?specific:document.getElementById(pageTarget(request.page,connected))
      if(request.page==='academy'&&(!target||target.classList.contains('oe-ac-loading'))&&tries++<120){frame=window.requestAnimationFrame(move);return}
      if(target?.getClientRects().length){if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');if(request.move&&lastMove.current!==request)target.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:'instant'});lastMove.current=request}
   }
   frame=window.requestAnimationFrame(move)
   return()=>window.cancelAnimationFrame(frame)
 },[focused,request,connected])
 const navigate=(hash:string)=>{
   if(!focused)return false
   const page=route(hash);if(!page)return false
   // Keep legacy fragment URLs; never recreate or unmount engineering components.
   if(window.location.hash!==hash){window.history.pushState(null,'',hash);window.dispatchEvent(new Event('hashchange'))}
   setRequest({page,hash,move:true});return true
 }
 const change=(next:boolean)=>{
   try{window.localStorage.setItem(WORKSPACE_MODE_KEY,next?'focused':'all')}catch{/* Session preference still works. */}
   if(next){const hash=window.location.hash;setRequest({page:route(hash)??'overview',hash,move:false})}
   setFocused(next)
 }
 const intercept=(event:MouseEvent<HTMLElement>)=>{
   if(!focused||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.defaultPrevented)return
   const a=(event.target instanceof Element?event.target.closest('a[href^="#"]'):null)
   if(!a||a.closest('.oe-workspace-sidebar')||a.hasAttribute('download')||a.getAttribute('target'))return
   const hash=a.getAttribute('href');if(hash&&navigate(hash)){event.preventDefault();event.stopPropagation()}
 }
 return {focused,page:request.page,change,navigate,intercept,hidden:(page:PageId)=>focused&&request.page!==page}
}
