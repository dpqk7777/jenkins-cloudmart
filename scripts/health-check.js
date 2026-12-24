import {readFileSync} from 'node:fs';
const base=process.env.CLOUDMART_BASE_URL;if(!base)throw Error('Missing CLOUDMART_BASE_URL');
const expected=JSON.parse(readFileSync('dist/build-info.json','utf8'));
const pkg=JSON.parse(readFileSync('package.json','utf8'));
for(let i=1;i<=15;i++){
 try{const r=await fetch(new URL('/health',base),{signal:AbortSignal.timeout(3000)});const h=await r.json();if(r.ok&&h.status==='ok'&&h.service===pkg.name&&h.version===pkg.version&&h.commit===expected.commit&&h.storage==='dynamodb'){console.log('Health Check PASSED',h);process.exit(0);}throw Error('Service/version/commit mismatch');}catch(e){console.log(`Attempt ${i}: ${e.message}`);if(i<15)await new Promise(r=>setTimeout(r,3000));}
}
process.exit(1);
