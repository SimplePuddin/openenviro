/** Verification-only runtime barrier. Never loaded by normal application startup or npm. */
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import dgram from 'node:dgram';
import {syncBuiltinESMExports} from 'node:module';
const blocked=()=>{const e=new Error('Network access is disabled by the OpenEnviro runtime verification gate.');e.code='OPENENVIRO_NETWORK_DENIED';throw e;};
globalThis.fetch=blocked;
if('WebSocket' in globalThis)globalThis.WebSocket=class {constructor(){blocked();}};
net.connect=blocked;net.createConnection=blocked;net.Socket.prototype.connect=blocked;
tls.connect=blocked;http.request=blocked;http.get=blocked;https.request=blocked;https.get=blocked;
dns.lookup=blocked;dns.resolve=blocked;dns.promises.lookup=blocked;dns.promises.resolve=blocked;
dgram.createSocket=blocked;
syncBuiltinESMExports();
