import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {chartYearIndex,chartChange,chartCsv,inspectorCopy} from '../../../apps/web/src/chartInspector.ts'
import {resolveTheme,readTheme,saveTheme,themeCopy,THEME_KEY} from '../../../apps/web/src/themePreference.ts'
const years=[2020,2021,2022], series=[{label:'Mass (t)',values:[-2,3.25,NaN]},{label:'Energy (kWh)',values:[0,1e-7,1e21]}]
for(const [chosen,design,expected] of [[null,2021,1],[2022,2021,2],[1999,2022,2],[1999,1998,0],[null,null,0]] as const)test(`chart year ${chosen}/${design}`,()=>assert.equal(chartYearIndex(years,chosen,design??undefined),expected))
test('empty annual result',()=>assert.equal(chartYearIndex([],2020,2020),-1))
for(const [values,index,expected] of [[[1,5],1,4],[[5,1],1,-4],[[5,5],1,0],[[1,5],0,null],[[1,5],2,null],[[1,5],-1,null],[[1,NaN],1,null],[[Infinity,2],1,null],[[Number.MAX_VALUE,-Number.MAX_VALUE],1,null],[[1,2],.5,null]] as const)test(`delta ${values.join('/')}/${index}`,()=>assert.equal(chartChange(values,index),expected))
test('CSV exact values, UTF8 BOM, CRLF, missing not zero',()=>assert.equal(chartCsv('Year',years,series),'\uFEFF"Year","Mass (t)","Energy (kWh)"\r\n2020,-2,0\r\n2021,3.25,1e-7\r\n2022,,1e+21\r\n'))
test('CSV formula-safe text',()=>assert.equal(chartCsv('Year',[2020],[{label:' =HYPERLINK("x")',values:[1]}]),'\uFEFF"Year","\' =HYPERLINK(""x"")"\r\n2020,1\r\n'))
test('CSV escapes quote and comma',()=>assert.equal(chartCsv('Y,"ear',[2020],[{label:'m³, t',values:[2]}]),'\uFEFF"Y,""ear","m³, t"\r\n2020,2\r\n'))
test('CSV rejects unequal lengths',()=>assert.throws(()=>chartCsv('Year',years,[{label:'x',values:[1]}]),RangeError))
test('CSV rejects noninteger years',()=>assert.throws(()=>chartCsv('Year',[2020.5],[{label:'x',values:[1]}]),RangeError))
test('CSV infinity and negative infinity are empty',()=>assert.equal(chartCsv('Year',[2020],[{label:'a',values:[Infinity]},{label:'b',values:[-Infinity]}]),'\uFEFF"Year","a","b"\r\n2020,,\r\n'))
for(const [input,expected] of [['light','light'],['dark','dark'],['system','system'],['Light','dark'],[null,'dark'],[{},'dark']] as const)test(`theme resolution ${String(input)}`,()=>assert.equal(resolveTheme(input),expected))
test('theme storage read/write only dedicated key',()=>{const m=new Map<string,string>();const storage={getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)}};assert.equal(readTheme(storage),'dark');assert.ok(saveTheme(storage,'light'));assert.equal(readTheme(storage),'light');assert.deepEqual([...m],[ [THEME_KEY,'light'] ])})
test('theme storage unavailable',()=>{assert.equal(readTheme(null),'dark');assert.equal(saveTheme(null,'light'),false)})
test('theme storage exceptions safely handled',()=>{const s={getItem(){throw Error('blocked')},setItem(){throw Error('quota')}};assert.equal(readTheme(s),'dark');assert.equal(saveTheme(s,'light'),false)})
for(const lang of ['en','tr','de'] as const)test(`complete ${lang} design copy`,()=>{assert.equal(Object.keys(themeCopy[lang]).length,Object.keys(themeCopy.en).length);assert.equal(Object.keys(inspectorCopy[lang]).length,Object.keys(inspectorCopy.en).length);assert.ok([...Object.values(themeCopy[lang]),...Object.values(inspectorCopy[lang])].every(v=>v.length>0))})
const css=readFileSync(new URL('../../../apps/web/src/designTheme.css',import.meta.url),'utf8')
function color(key:string){const m=css.match(new RegExp('--oe-c-'+key+':(#[0-9a-f]{6});'));assert.ok(m);return m[1]}
function lum(hex:string){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0)}
for(const [fg,bg,min] of [['edf5f0','0d1715',4.5],['edf5f0','16221f',4.5],['b1c5ba','16221f',4.5],['83dba0','101b18',4.5],['0d1715','83dba0',4.5],['668276','101b18',3],['f9dc78','16221f',3],['60a5fa','101914',4.5],['d6a477','101914',4.5],['fca5a5','3a2020',4.5]] as const)test(`light contrast ${fg}/${bg}`,()=>{const x=lum(color(fg)),y=lum(color(bg));assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=min)})
test('theme CSS local assets only',()=>assert.ok(!/@import\b|url\s*\(/i.test(css)))
