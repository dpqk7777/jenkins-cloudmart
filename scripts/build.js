import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
rmSync('dist',{recursive:true,force:true});mkdirSync('dist');
for(const name of ['src','public','package.json','package-lock.json'])cpSync(name,`dist/${name}`,{recursive:true});
let commit='local';try{commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}
writeFileSync('dist/build-info.json',JSON.stringify({commit,build:process.env.BUILD_NUMBER||'local',createdAt:new Date().toISOString()},null,2));
console.log('Build complete: dist/');
