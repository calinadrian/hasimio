/** A personal LAN companion: forward only authenticated routes from one
 * explicitly supplied TV IP to a loopback-only Hasimio Engine. No public
 * network service, no arbitrary external proxy, no change to standard Engine. */
import {createServer,request} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {networkInterfaces} from 'node:os';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const privateIP=ip=>typeof ip==='string'&&/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)&&ip.split('.').length===4&&ip.split('.').every(n=>/^\d{1,3}$/.test(n)&&Number(n)<=255);
const cleanIP=ip=>String(ip||'').replace(/^::ffff:/,'');
export function authorizeWidget(req,{host,port,tv,token}){
 if(cleanIP(req.socket?.remoteAddress)!==tv||req.headers.host!==host+':'+port)return undefined;
 const origin=req.headers.origin;
 if(origin&&origin!=='null'&&origin!=='file://'&&!/^widget:\/\/[A-Za-z0-9_.-]+$/.test(origin))return undefined;
 const match=/^\/tizen\/([a-f0-9]{32})(\/api\/[^#]*)$/.exec(req.url||'');
 if(!match||!timingSafeEqual(Buffer.from(match[1]),Buffer.from(token))||/\\|%5c|%2f/i.test(match[2])||/\/\.\.?\//.test(match[2]))return undefined;
 if(!['GET','HEAD','POST','PATCH','DELETE','OPTIONS'].includes(req.method))return undefined;
 return {route:match[2],origin};
}
export function rewriteLocalPlaylist(text,token){
 // Only internal root-relative live / torrent resource paths need a prefix.
 // Normal HLS relative segment and init paths already inherit the token path.
 return text.replace(/(^|["=, \t])(?=\/api\/(?:live-tv|torrents)\/)/gm,'$1/tizen/'+token);
}
export function createProxy({host,port,tv,token,backend}){
 return createServer((req,res)=>{
  const authorized=authorizeWidget(req,{host,port,tv,token});
  if(!authorized){res.writeHead(403,{'Cache-Control':'no-store'});res.end('TV connection not authorized.');return;}
  const cors=authorized.origin?{'Access-Control-Allow-Origin':authorized.origin,'Vary':'Origin','Access-Control-Allow-Methods':'GET, HEAD, POST, PATCH, DELETE, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Range, Authorization','Access-Control-Expose-Headers':'Content-Length, Content-Range, Accept-Ranges'}:{};
  if(req.method==='OPTIONS'){res.writeHead(204,cors);res.end();return;}
  const headers={host:'127.0.0.1:'+backend};
  for(const name of ['content-type','content-length','range','authorization','accept','if-none-match','if-modified-since'])if(req.headers[name]!==undefined)headers[name]=req.headers[name];
  const upstream=request({hostname:'127.0.0.1',port:backend,path:authorized.route,method:req.method,headers},result=>{
   const outgoing={...result.headers,...cors,'Referrer-Policy':'no-referrer','Cache-Control':'no-store'};
   if(/mpegurl/i.test(String(result.headers['content-type']||''))&&req.method!=='HEAD'){
    const chunks=[];let total=0;
    result.on('data',chunk=>{total+=chunk.length;if(total>1024*1024){result.destroy();if(!res.headersSent)res.writeHead(502,cors).end('Oversized playlist.');}else chunks.push(chunk)});
    result.on('end',()=>{if(res.writableEnded)return;const data=Buffer.from(rewriteLocalPlaylist(Buffer.concat(chunks).toString('utf8'),token));delete outgoing['transfer-encoding'];delete outgoing['content-encoding'];outgoing['content-length']=data.length;res.writeHead(result.statusCode||502,outgoing);res.end(data);});
    result.on('error',()=>{if(!res.headersSent)res.writeHead(502,cors).end();else res.destroy();});
   }else{res.writeHead(result.statusCode||502,outgoing);result.pipe(res);}
  });
  upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502,cors).end('Companion engine unavailable.');else res.destroy();});
  req.on('aborted',()=>upstream.destroy());res.on('close',()=>upstream.destroy());req.pipe(upstream);
 });
}
async function run(){
 const arg=process.argv.slice(2),read=name=>{const i=arg.indexOf(name);return i>=0?arg[i+1]:undefined;};
 const tv=read('--tv'),host=read('--host'),port=Number(read('--port')||11475);
 if(!privateIP(tv)||!privateIP(host)||!Object.values(networkInterfaces()).flat().some(item=>item.address===host)||!Number.isInteger(port)||port<1||port>65535)throw Error('Usage: node scripts/tizen-companion.mjs --host YOUR_COMPUTER_LAN_IP --tv YOUR_TV_LAN_IP [--port 11475]');
 const state=path.join(root,'.cache','tizen-companion');await mkdir(state,{recursive:true,mode:0o700});
 const tokenPath=path.join(state,'connection-key');
 let token;try{token=(await readFile(tokenPath,'utf8')).trim();}catch(e){if(e.code!=='ENOENT')throw e;}
 if(!token||!/^[a-f0-9]{32}$/.test(token)){token=randomBytes(16).toString('hex');await writeFile(tokenPath,token+'\n',{mode:0o600});}
 // The existing LG app uses a 64 MiB rolling cache. Keep that target here too,
 // on the companion (not TV); the engine protects pinned pieces from eviction.
 process.env.HASIMIO_CACHE_DIR=path.join(state,'cache');process.env.HASIMIO_PIECE_CACHE_MB='64';process.env.HASIMIO_TIZEN_COMPANION='1';
 const {startEngine}=await import('../server/engine.mjs');
 const engine=await startEngine({host:'127.0.0.1',port:0});
 const proxy=createProxy({host,port,tv,token,backend:engine.port});
 try{await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(port,host,resolve);});}
 catch(e){await engine.close();throw e;}
 console.log('Samsung companion is ready for TV '+tv);
 console.log('Enter in Hasimio Settings: http://'+host+':'+port);
 console.log('Connection key (private, enter only on your TV): '+token);
 console.log('Keep this terminal open while using Hasimio. Press Ctrl+C to stop.');
 let closing=false;for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,async()=>{if(closing)return;closing=true;proxy.close();proxy.closeAllConnections();await engine.close();process.exit(0);});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)run().catch(e=>{console.error(e.message);process.exit(1);});
