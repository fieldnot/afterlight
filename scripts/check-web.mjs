import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const temp=mkdtempSync(join(tmpdir(),'afterlight-'));
try {
 const html=readFileSync('index.html','utf8');
 const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!(/\bsrc\s*=/.test(m[1]))&&(!/\btype\s*=/.test(m[1])||/type=["'](?:module|text\/javascript|application\/javascript)["']/.test(m[1])));
 if(!scripts.length) throw Error('No inline scripts found');
 for(const [i,m] of scripts.entries()){const file=join(temp,'inline-'+i+(/type=["']module/.test(m[1])?'.mjs':'.js'));writeFileSync(file,m[2]);execFileSync(process.execPath,['--check',file],{stdio:'inherit'});}
 for(const name of ['city3d.js','world3d.js','commercial-shop.js']){const file=join(temp,name+'.mjs');writeFileSync(file,readFileSync(name));execFileSync(process.execPath,['--check',file],{stdio:'inherit'});}
 const catalog=JSON.parse(readFileSync('store/commercial-catalog.json','utf8'));
 if(catalog.checkoutEnabled!==false)throw Error('Commercial beta checkout must remain disabled');
 const groups=['passes','diamonds','dailyDeals','resourceExchange','speedups'];
 const products=groups.flatMap(k=>{if(!Array.isArray(catalog[k])||!catalog[k].length)throw Error('Missing catalog group '+k);return catalog[k];});
 if(new Set(products.map(p=>p.id)).size!==products.length)throw Error('Duplicate product ID');
 for(const p of products){if(typeof p.id!=='string'||!p.id)throw Error('Missing product ID');for(const k of ['cents','diamonds','quantity','minutes','daily','immediate','days'])if(k in p&&(!Number.isSafeInteger(p[k])||p[k]<=0))throw Error('Invalid product value '+p.id+' '+k);}
 if(!html.includes('commercial-shop.js'))throw Error('Shop is not connected');
 console.log('JavaScript syntax and disabled commercial catalog checks passed');
} finally {rmSync(temp,{recursive:true,force:true});}
