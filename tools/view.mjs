// Usage: node tools/view.mjs <outDir> <file.glb>...  Renders each model from two sides. Needs dev server on 5199.
import {chromium} from 'playwright'; import {basename} from 'node:path';
const [out,...files]=process.argv.slice(2);
const b=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--enable-gpu']});
await Promise.all(files.map(async f=>{const p=await b.newPage({viewport:{width:1200,height:420}});
await p.goto(`http://localhost:${process.env.PORT || 5199}/tools/view.html?m=`+encodeURIComponent('/@fs'+f));
await p.waitForFunction('window.info',null,{timeout:55000}).catch(()=>{});console.log(basename(f),JSON.stringify(await p.evaluate('window.info')));
await p.screenshot({path:`${out}/${basename(f,'.glb')}.png`});}));await b.close();
