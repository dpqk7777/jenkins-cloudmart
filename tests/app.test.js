import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createApp} from '../src/server.js';import {createStore} from '../src/store.js';
async function setup(t){const dir=mkdtempSync(join(tmpdir(),'cloudmart-'));const file=join(dir,'store.json');const server=createApp({dataFile:file});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});const base=`http://127.0.0.1:${server.address().port}`;return {file, advance:async id=>{const r=await fetch(base+'/api/orders/'+encodeURIComponent(id)+'/next-status',{method:'POST'});return [r.status,await r.json()];}, cancel:async id=>{const r=await fetch(base+'/api/orders/'+encodeURIComponent(id)+'/cancel',{method:'POST'});return [r.status,await r.json()];}, get:async path=>{const r=await fetch(base+path);return [r.status,await r.json()];},order:async (items,extra={})=>{const r=await fetch(base+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items,...extra})});return [r.status,await r.json()];}};}
test('health endpoint reports service and version',async t=>{const a=await setup(t);const [s,b]=await a.get('/health');assert.equal(s,200);assert.equal(b.status,'ok');assert.equal(b.service,'cloudmart-node');assert.match(b.version,/^\d+\.\d+\.\d+$/);});
test('catalog returns six products',async t=>{const a=await setup(t);const [s,b]=await a.get('/api/products');assert.equal(s,200);assert.equal(b.length,6);});
test('server calculates price, ignores client price',async t=>{const a=await setup(t);const [s,b]=await a.order([{id:'cloud',quantity:1,price:1}]);assert.equal(s,201);assert.equal(b.total,129000);});
test('rejects zero, negative and fractional quantities',async t=>{const a=await setup(t);for(const quantity of [0,-1,1.5])assert.equal((await a.order([{id:'cloud',quantity}]))[0],400);});
test('rejects unknown product',async t=>{const a=await setup(t);assert.equal((await a.order([{id:'missing',quantity:1}]))[0],404);});
test('rejects overselling and leaves stock unchanged',async t=>{const a=await setup(t);assert.equal((await a.order([{id:'cloud',quantity:13}]))[0],409);assert.equal((await a.get('/api/products'))[1][0].stock,12);});
test('valid order decreases inventory',async t=>{const a=await setup(t);await a.order([{id:'cloud',quantity:2}]);assert.equal((await a.get('/api/products'))[1][0].stock,10);});
test('duplicate lines cannot bypass stock checks',async t=>{const a=await setup(t);assert.equal((await a.order([{id:'cloud',quantity:7},{id:'cloud',quantity:6}]))[0],409);});
test('multi-product failure does not partially deduct stock',async t=>{const a=await setup(t);assert.equal((await a.order([{id:'cloud',quantity:1},{id:'gpu',quantity:99}]))[0],409);assert.equal((await a.get('/api/products'))[1][0].stock,12);});
test('order persists in JSON and can be read after reopening store',async t=>{const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:1}]);assert.equal(createStore(a.file).orders()[0].id,o.id);assert.equal((await a.get('/api/orders'))[1].length,1);});
test('v1.1: 10 percent discount on 258000 won',async t=>{const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:2}]);assert.equal(o.subtotal,258000);assert.equal(o.discount,25800);assert.equal(o.total,232200);});
test('empty order rejected',async t=>{const a=await setup(t);assert.equal((await a.order([]))[0],400);});

test('CLOUD10 discounts a 129000 won order',async t=>{const a=await setup(t);const [s,o]=await a.order([{id:'cloud',quantity:1}],{coupon:' cloud10 '});assert.equal(s,201);assert.equal(o.discount,12900);assert.equal(o.total,116100);assert.equal(o.coupon,'CLOUD10');});
test('AI20 beats automatic discount without stacking',async t=>{const a=await setup(t);const [s,o]=await a.order([{id:'cloud',quantity:2}],{coupon:'AI20'});assert.equal(s,201);assert.equal(o.discount,51600);assert.equal(o.total,206400);});
test('automatic discount beats weaker fixed coupon',async t=>{const a=await setup(t);const [s,o]=await a.order([{id:'cloud',quantity:2}],{coupon:'WELCOME5000'});assert.equal(s,201);assert.equal(o.discount,25800);assert.equal(o.total,232200);});
test('WELCOME5000 fixed discount ignores client discount',async t=>{const a=await setup(t);const [s,o]=await a.order([{id:'agent',quantity:1}],{coupon:'WELCOME5000',discount:89000});assert.equal(s,201);assert.equal(o.discount,5000);assert.equal(o.total,84000);});
test('unknown coupon is rejected without changing stock',async t=>{const a=await setup(t);assert.equal((await a.order([{id:'cloud',quantity:1}],{coupon:'NOPE'}))[0],400);assert.equal((await a.get('/api/products'))[1][0].stock,12);assert.equal((await a.get('/api/orders'))[1].length,0);});
test('expired coupon is rejected',async t=>{const a=await setup(t);assert.equal((await a.order([{id:'cloud',quantity:1}],{coupon:'EXPIRED10'}))[0],400);});
test('multiple coupons are rejected',async t=>{const a=await setup(t);assert.equal((await a.order([{id:'cloud',quantity:1}],{coupon:['CLOUD10','AI20']}))[0],400);});
test('coupon metadata exposes only active codes',async t=>{const a=await setup(t);const [s,b]=await a.get('/api/info');assert.equal(s,200);assert.equal(b.coupons.length,3);assert.ok(!b.coupons.some(c=>c.code==='EXPIRED10'));});

test('cancelling a multi-product order restores stock and preserves money', async t => {
 const a=await setup(t);
 const [,o]=await a.order([{id:'cloud',quantity:2},{id:'gpu',quantity:1}],{coupon:'AI20'});
 assert.equal(o.status,'COMPLETED');
 const [status,c]=await a.cancel(o.id);
 assert.equal(status,200); assert.equal(c.status,'CANCELLED');
 assert.equal(c.total,o.total); assert.equal(c.coupon,'AI20'); assert.ok(c.cancelledAt);
 const [,products]=await a.get('/api/products');
 assert.equal(products.find(p=>p.id==='cloud').stock,12);
 assert.equal(products.find(p=>p.id==='gpu').stock,8);
 assert.equal(createStore(a.file).orders()[0].status,'CANCELLED');
});
test('duplicate cancellation is rejected without restoring stock twice',async t=>{
 const a=await setup(t); const [,o]=await a.order([{id:'cloud',quantity:2}]);
 assert.equal((await a.cancel(o.id))[0],200);
 assert.equal((await a.cancel(o.id))[0],409);
 assert.equal((await a.get('/api/products'))[1][0].stock,12);
});
test('unknown cancellation returns 404 without changing existing data',async t=>{
 const a=await setup(t); await a.order([{id:'cloud',quantity:1}]);
 const before=readFileSync(a.file,'utf8');
 assert.equal((await a.cancel('missing-order'))[0],404);
 assert.equal(readFileSync(a.file,'utf8'),before);
 // New orders must have explicit state even if cancellation target is missing.
 assert.equal((await a.get('/api/orders'))[1][0].status,'COMPLETED');
});
test('legacy order without status is readable and cancellable after reopening',async t=>{
 const a=await setup(t); const [,o]=await a.order([{id:'cloud',quantity:2}]);
 const saved=JSON.parse(readFileSync(a.file,'utf8')); delete saved.orders[0].status;
 writeFileSync(a.file,JSON.stringify(saved));
 const store=createStore(a.file);
 assert.equal(store.orders()[0].status,'COMPLETED');
 const c=store.cancel(o.id); assert.equal(c.status,'CANCELLED');
 assert.equal(createStore(a.file).products()[0].stock,12);
});

test('shipping advances from COMPLETED to PREPARING to SHIPPING to DELIVERED',async t=>{
 const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:1}]);
 for(const status of ['PREPARING','SHIPPING','DELIVERED']){
  const [code,updated]=await a.advance(o.id);assert.equal(code,200);assert.equal(updated.status,status);
 }
 assert.equal((await a.advance(o.id))[0],409);
});
test('PREPARING order can be cancelled and stock restored',async t=>{
 const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:2}]);assert.equal((await a.advance(o.id))[0],200);
 assert.equal((await a.cancel(o.id))[0],200);assert.equal((await a.get('/api/products'))[1][0].stock,12);
});
test('SHIPPING and DELIVERED cannot be cancelled',async t=>{
 const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:1}]);await a.advance(o.id);await a.advance(o.id);
 assert.equal((await a.cancel(o.id))[0],409);await a.advance(o.id);assert.equal((await a.cancel(o.id))[0],409);
 assert.equal((await a.get('/api/products'))[1][0].stock,11);
});
test('cancelled and unknown orders cannot advance',async t=>{
 const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:1}]);await a.cancel(o.id);
 assert.equal((await a.advance(o.id))[0],409);assert.equal((await a.advance('missing'))[0],404);
});
test('stats excludes cancelled orders and preserves discount',async t=>{
 const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:2}],{coupon:'AI20'});const [,c]=await a.order([{id:'cloud',quantity:1}]);await a.cancel(c.id);await a.advance(o.id);
 const [code,s]=await a.get('/api/stats');assert.equal(code,200);assert.equal(s.totalOrders,2);assert.equal(s.cancelledOrders,1);assert.equal(s.preparingOrders,1);assert.equal(s.netSales,206400);
});
test('shipping state persists after reopening JSON store',async t=>{
 const a=await setup(t);const [,o]=await a.order([{id:'cloud',quantity:1}]);await a.advance(o.id);
 assert.equal(createStore(a.file).orders()[0].status,'PREPARING');
});

test('CloudMart AI UI points to same-origin recommendation and agent routes',async t=>{const a=await setup(t);const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');assert.match(html,/id="aiForm"/);assert.match(html,/value="recommend"/);assert.match(html,/value="agent"/);assert.ok(js.includes("'/api/ai/' + mode"));});
