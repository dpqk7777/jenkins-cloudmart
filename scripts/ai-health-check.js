import { execFileSync } from 'node:child_process';
const base = process.env.CLOUDMART_BASE_URL;
if (!base) throw Error('Missing CLOUDMART_BASE_URL');
const commit = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
for(let i=1;i<=15;i++) {
  try {
    const r=await fetch(new URL('/api/ai/health',base),{signal:AbortSignal.timeout(5000)});
    const h=await r.json();
    if (!r.ok || h.status!=='ok' || h.service!=='cloudmart-ai' || h.version!=='1.0.0' || h.commit!==commit || h.storage!=='dynamodb') throw Error('AI health mismatch');
    const rr=await fetch(new URL('/api/ai/recommend',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'Docker Jenkins'}),signal:AbortSignal.timeout(5000)});
    if(!rr.ok || !Array.isArray((await rr.json()).products)) throw Error('AI recommendation API mismatch');
    console.log('AI Health Check PASSED',h); process.exit(0);
  } catch(e) {console.log(`Attempt ${i}: ${e.message}`); if(i<15) await new Promise(r=>setTimeout(r,3000));}
}
process.exit(1);
