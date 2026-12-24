import { createServer } from 'node:http';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStats } from './stats.js';
import { createStore, StoreError, policy, activeCoupons } from './store.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const pkg=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8'));
const assets={'/':['index.html','text/html; charset=utf-8'],'/styles.css':['styles.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
function metadata(){try{return JSON.parse(readFileSync(resolve(root,'build-info.json'),'utf8'));}catch{return {};}}
export function createApp({dataFile=process.env.DATA_FILE||resolve(process.cwd(),'data/store.json'), store: providedStore}={}){
 const store=providedStore??createStore(dataFile);const meta=metadata();
 const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 return createServer(async(req,res)=>{try{
  const path=new URL(req.url,'http://localhost').pathname;const method=req.method;
  if(method==='GET'&&assets[path]){const [file,type]=assets[path];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(readFileSync(resolve(root,'public',file)));}
  if(method==='GET'&&path==='/health'){if(store.ready)await store.ready();return send(res,200,{status:'ok',service:pkg.name,version:pkg.version,commit:meta.commit||'local',storage:providedStore?'dynamodb':'json'});}
  if(method==='GET'&&path==='/api/info')return send(res,200,{service:pkg.name,version:pkg.version,commit:meta.commit||'local',build:meta.build||'local',policy,coupons:activeCoupons()});
  if(method==='GET'&&path==='/api/products')return send(res,200,await store.products());
  if(method==='GET'&&path==='/api/orders')return send(res,200,await store.orders());
  if(method==='GET'&&path==='/api/stats')return send(res,200,buildStats(await store.orders()));
  const advanceMatch=path.match(/^\/api\/orders\/([^/]+)\/next-status$/);
  if(method==='POST'&&advanceMatch)return send(res,200,await store.advance(advanceMatch[1]));
  const cancelMatch=path.match(/^\/api\/orders\/([^/]+)\/cancel$/);
  if(method==='POST'&&cancelMatch)return send(res,200,await store.cancel(cancelMatch[1]));
  if(method==='POST'&&path==='/api/orders'){
   if(!String(req.headers['content-type']).startsWith('application/json'))return send(res,415,{error:'JSON 요청만 지원합니다.'});
   let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>32768){send(res,413,{error:'요청이 너무 큽니다.'});return;}chunks.push(chunk);}
   let body;try{body=JSON.parse(Buffer.concat(chunks).toString());}catch{return send(res,400,{error:'잘못된 JSON입니다.'});}
   return send(res,201,await store.order(body?.items,body?.coupon));
  }
  return send(res,404,{error:'Not found'});
 }catch(e){if(e instanceof StoreError)return send(res,e.status,{error:e.message});console.error(e);if(!res.headersSent)send(res,500,{error:'서버 오류'});else res.end();}});
}
if(process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url))){const port=Number(process.env.PORT||3000);const store=process.env.STORE_BACKEND==='dynamodb'?await (await import('./dynamoStore.js')).createDynamoStore():undefined;createApp({store}).listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`CloudMart v${pkg.version} listening on ${port}`));}
