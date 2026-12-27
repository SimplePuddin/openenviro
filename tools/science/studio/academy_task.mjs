// A separate renderer for both the student preview and the distributed worksheet.
// No engine, answer digest, marking rule, pilot state or private field travels with it.
export function acStudent(task,lang,rows,title,question,unit,identity){
 const text=(tr,en,de)=>({tr,en,de})[lang]
 const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const form='<article><small>OpenEnviro · Academy · '+esc(identity.slice(0,12))+'</small>'+
   '<h1>'+esc(title)+'</h1><p>'+esc(question)+'</p><dl>'+
   rows.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+
   '</dl><label for="response">'+text('Yanıt','Answer','Antwort')+' · '+esc(unit)+'</label>'+
   '<input id="response" inputmode="decimal" autocomplete="off" maxlength="16" required>'+
   '<button id="send" type="button">'+text('Yanıtı indir','Download answer','Antwort speichern')+' · JSON</button>'+
   '<p id="notice" role="status"></p><small>'+text('Yalnızca istenen birimde yaz. Ad ekleme. Dosyayı eğitmenine kendin ilet.',
   'Use the requested unit. Omit your name. Share the file with your instructor yourself.',
   'Geforderte Einheit verwenden. Keinen Namen eintragen. Datei selbst an die Lehrkraft geben.')+'</small></article>'
 const css='*{box-sizing:border-box}body{margin:0;background:#edf3ee;color:#173734;font:17px/1.55 system-ui,sans-serif}article{max-width:670px;margin:5vh auto;background:white;border-top:7px solid #126453;padding:clamp(18px,5vw,42px);border-radius:14px}h1{font-size:clamp(25px,4vw,34px);line-height:1.15}small{color:#3b675d}dl div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #dae8e2;padding:9px 0}dd{margin:0;font-weight:650}input,button{display:block;width:100%;margin-top:8px;font:inherit;border:1px solid #54796e;border-radius:7px;padding:11px}button{background:#155c4e;color:#fff;cursor:pointer}'
 const script="'use strict';const task="+JSON.stringify(task)+",id="+JSON.stringify(identity)+
   ",msg="+JSON.stringify(text('Geçerli bir sayı gir.','Enter a valid number.','Gültige Zahl eingeben.'))+
   ";document.getElementById('send').onclick=()=>{const x=document.getElementById('response').value.trim().replace(',','.'),status=document.getElementById('notice');"+
   "if(!/^(0|[1-9][0-9]{0,9})([.][0-9]{1,4})?$/.test(x)||Number(x)>1e9){status.textContent=msg;return}status.textContent='';"+
   "const b=new Blob([JSON.stringify({format:'oe-academy-response/1',id,value:Number(x),unit:task.unit})],{type:'application/json'});"+
   "const link=document.createElement('a');link.href=URL.createObjectURL(b);link.download='OpenEnviro_Response_'+id.slice(0,12)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)}"
 return {form,script,css}
}
export async function acStudentPage(doc,lang){
 async function hash(text){
   const a=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))
   return btoa(String.fromCharCode(...a))
 }
 const csp="default-src 'none'; script-src 'sha256-"+await hash(doc.script)+"'; style-src 'sha256-"+await hash(doc.css)+"'; connect-src 'none'; form-action 'none'; base-uri 'none'"
 return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpenEnviro · Academy</title><style>'+doc.css+'<'+
   '/style></head><body>'+doc.form+'<script>'+doc.script+'<'+'/script></body></html>'
}
