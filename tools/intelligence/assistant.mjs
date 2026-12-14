import {readFileSync,statSync} from 'node:fs'
import {captured} from '../unified/session.mjs'
import {runToolBounded} from '../../packages/connect/src/execution.mjs'
import {advise} from './intent.mjs'
const [locale,text,path,...rest]=process.argv.slice(2)
if(!text||rest.length||path&&statSync(path).size>1048576)throw Error('usage: assistant.mjs en|de|tr "question" [city.openenviro]')
const project=path?(await captured(readFileSync(path))).document:null
console.log(JSON.stringify(await advise({text,locale,project,call:runToolBounded}),null,2))
