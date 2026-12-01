import { mkdir, copyFile, cp, stat, rm } from 'node:fs/promises';
// Always stage a clean build so deleted assets cannot ship from an older release.
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
for(const file of ['index.html','city3d.js','world3d.js']) await copyFile(file,'dist/'+file);
await cp('support','dist/support',{recursive:true});
const art=await stat('genesis-art').catch(e=>{if(e.code==='ENOENT')return null;throw e;});
if(art?.isDirectory()) await cp('genesis-art','dist/genesis-art',{recursive:true});
else throw Error('Required genesis-art directory is missing; refusing to stage an incomplete release.');
console.log('Web game staged');
