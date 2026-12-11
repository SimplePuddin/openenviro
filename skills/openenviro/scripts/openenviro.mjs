#!/usr/bin/env node
/** Fixed, version-checked local CLI launcher. No install, network or shell expansion. */
import {existsSync,realpathSync,readSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const expected='0.1.0-alpha.8';
const configured=process.env.OPENENVIRO_CONNECT_CLI;
if(configured&&!isAbsolute(configured)){process.stderr.write('OPENENVIRO_CONNECT_CLI must be an explicit absolute path.\n');process.exit(5);}
const choices=configured?[configured]:[fileURLToPath(new URL('../../dist/cli.mjs',import.meta.url)),fileURLToPath(new URL('../../../packages/connect/src/cli.mjs',import.meta.url))];
const candidate=choices.find(existsSync);
if(!candidate){process.stderr.write('OpenEnviro engine unavailable. Install the matching local Connect package or configure its absolute CLI path. No calculation was performed.\n');process.exit(4);}
const cli=realpathSync(candidate);
const version=spawnSync(process.execPath,[cli,'--version'],{encoding:'utf8',timeout:10000,maxBuffer:4096,windowsHide:true});
if(version.status!==0||version.stdout.trim()!==expected){process.stderr.write('OpenEnviro engine version unavailable or mismatched. No calculation was performed.\n');process.exit(4);}
const args=process.argv.slice(2),needsStdin=!['catalog','schema','--version','--help','help','-h'].includes(args[0])&&!args.includes('--project')&&!args.includes('--archive')&&(!args.includes('--input')||args[args.indexOf('--input')+1]==='-');
let input;
if(needsStdin&&!process.stdin.isTTY){const max=8*1024*1024,buffer=Buffer.alloc(max+1);let n=0;while(n<buffer.length){const count=readSync(0,buffer,n,buffer.length-n,null);if(!count)break;n+=count;}if(n>max){process.stderr.write('OpenEnviro input limit exceeded.\n');process.exit(5);}input=buffer.subarray(0,n);}
const result=spawnSync(process.execPath,[cli,...args],{input,stdio:input===undefined?'inherit':['pipe','inherit','inherit'],timeout:180000,windowsHide:true});
if(result.error){process.stderr.write('OpenEnviro execution unavailable or timed out.\n');process.exit(4);}
process.exitCode=result.status??4;
