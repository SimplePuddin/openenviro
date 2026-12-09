import assert from 'node:assert/strict'
import test from 'node:test'
import {activeWorkspaceLink,normalizeWorkspaceSearch,workspaceCopy,workspaceGroups,workspaceLinks,type WorkspaceLanguage} from '../../../apps/web/src/workspaceNavigation.ts'
const languages:WorkspaceLanguage[]=['en','tr','de']
for(const lang of languages){
  for(const connected of [true,false]){
    test(`${lang} ${connected?'connected':'independent'} routes are unique and complete`,()=>{
      const links=workspaceLinks(lang,connected);assert.equal(links.length,15);assert.equal(new Set(links.map(x=>x.id)).size,15);assert.equal(new Set(links.map(x=>x.href)).size,15)
      assert.deepEqual([...new Set(links.map(x=>x.group))],workspaceGroups)
      assert.equal(links.find(x=>x.id==='population')?.href,connected?'#city-population-lab':'#population-lab')
      assert.equal(links.find(x=>x.id==='waste')?.href,connected?'#city-waste-lab':'#waste-lab')
      for(const x of links){assert.ok(x.title.length>0);assert.equal(activeWorkspaceLink(x.href,connected),x.id);assert.ok(workspaceLinks(lang,connected,x.title).some(y=>y.id===x.id))}
    })
  }
}
for(const [value,expected] of [['NÜFUS','nufus'],['Atık','atik'],['İKLİM','iklim'],['Über  Größe','uber grosse'],['  abc\n def  ','abc def']]) test('search normalization '+value,()=>assert.equal(normalizeWorkspaceSearch(value),expected))
for(const [query,id] of [['Nufus','population'],['BEVÖLKERUNG','population'],['xlsx','population'],['metan','gas'],['wärme','gas'],['hcs','fleet'],['kompost','compost'],['şehir senaryosu','scenario'],['backup','library'],['deponie','landfill'],['bilesim','composition'],['missions','academy']])test('search '+query,()=>assert.ok(workspaceLinks('tr',true,query).some(x=>x.id===id)))
test('unknown query gives no result',()=>assert.deepEqual(workspaceLinks('en',false,'zzzzxxx123'),[]))
test('whitespace gives all links',()=>assert.equal(workspaceLinks('de',true,' \n ').length,15))
test('all words must match same tool',()=>assert.deepEqual(workspaceLinks('en',false,'methane population'),[]))
test('old fragments preserve navigation context',()=>{assert.equal(activeWorkspaceLink('#population-lab',true),'population');assert.equal(activeWorkspaceLink('#city-waste-lab',false),'waste')})
test('unknown fragment has no selected item',()=>{for(const hash of ['','#garbage','#oe-engineering-labs','javascript:alert(1)'])assert.equal(activeWorkspaceLink(hash,false),undefined)})
test('language copies have identical keys and nonempty values',()=>{const keys=Object.keys(workspaceCopy.en).sort();for(const l of languages){assert.deepEqual(Object.keys(workspaceCopy[l]).sort(),keys);assert.ok(Object.values(workspaceCopy[l]).every(x=>x.trim().length>0))}})
test('query does not change target or language',()=>{const one=workspaceLinks('de',true,'methane');assert.equal(one.length,1);assert.equal(one[0].title,'Gas, Energie & Klima');assert.equal(one[0].href,'#gas-lab')})

test('water route is available in three languages and both city modes',()=>{for(const lang of languages)for(const linked of [false,true]){const route=workspaceLinks(lang,linked).find(x=>x.id==='water');assert.equal(route?.href,'#water-lab');assert.equal(activeWorkspaceLink('#water-lab',linked),'water')}})

test('MRF route resolves in every locale and city mode',()=>{for(const language of languages)for(const connected of [false,true]){const route=workspaceLinks(language,connected).find(x=>x.id==='mrf');assert.equal(route?.href,'#mrf-lab');assert.equal(activeWorkspaceLink('#mrf-lab',connected),'mrf')}})

test('AD route resolves in every locale and city mode',()=>{for(const language of languages)for(const connected of [false,true]){const route=workspaceLinks(language,connected).find(x=>x.id==='ad');assert.equal(route?.href,'#ad-lab');assert.equal(activeWorkspaceLink('#ad-lab',connected),'ad');assert.ok(workspaceLinks(language,connected,'biogas').some(x=>x.id==='ad'))}})

test('WtE search and fragment in every language and mode',()=>{for(const lang of languages)for(const mode of [true,false]){assert.equal(workspaceLinks(lang,mode,'wte').find(x=>x.id==='wte')?.href,'#wte-lab');assert.equal(activeWorkspaceLink('#wte-lab',mode),'wte')}})
