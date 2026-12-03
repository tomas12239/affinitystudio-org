// Run with Node 22 and esbuild + playwright + React available in NODE_PATH.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const esbuild=require('esbuild');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const locales=JSON.parse(fs.readFileSync(path.join(root,'i18n/messages/en.json'),'utf8'));
async function bundle(component) {
 const isSafe=component==='SafeImage';
 const filename=path.join(root,'components/ui',isSafe?'safe-image.tsx':'retry-image.tsx');
 const entry=`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{${component}}from ${JSON.stringify(filename)};
 function App(){const[src,setSrc]=useState('/asset.png?sig=keep');const[visible,setVisible]=useState(true);window.swap=()=>setSrc('/new.png?sig=keep');window.hide=()=>setVisible(false);return <><button id="switch" onClick={()=>setSrc('/new.png?sig=keep')}>Switch</button>{visible&&<${component} src={src} alt="result" className="result" />}</>;}createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);`;
 const result=await esbuild.build({stdin:{contents:entry,resolveDir:root,loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'test-deps',setup(b){
 b.onResolve({filter:/^react(?:-dom)?(?:\/.*)?$/},args=>({path:require.resolve(args.path)}));
 b.onResolve({filter:/^lucide-react$/},()=>({path:'icons',namespace:'icons'}));
 b.onLoad({filter:/.*/,namespace:'icons'},()=>({contents:`import React from 'react';export const AlertCircle=props=><svg {...props}/>;export const Loader2=AlertCircle;export const ImageIcon=AlertCircle;`,loader:'jsx'}));
 b.onResolve({filter:/^next-intl$/},()=>({path:'intl',namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`export const useTranslations=()=>key=>(${JSON.stringify(locales.mediaRecovery)})[key];`,loader:'js'}));
 b.onResolve({filter:/^next\/image$/},()=>({path:'next-image',namespace:'next-image'}));
 b.onLoad({filter:/.*/,namespace:'next-image'},()=>({contents:`import React from 'react';export default function Image({fill,unoptimized,priority,...props}){return <img {...props}/>}`,loader:'jsx'}));
 b.onResolve({filter:/^@\//},args=>({path:path.join(root,args.path.slice(2)+'.ts')}));
 }}]});return result.outputFiles[0].text;
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const components=fs.readFileSync(path.join(root,'components/ui/safe-image.tsx'),'utf8').includes('useImageReload')?['SafeImage','RetryImage','RetryNextImage']:['RetryImage','RetryNextImage'];
 try{for(const component of components){console.log('BUNDLE',component);const code=await bundle(component);console.log('BUNDLED',component);for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const page=await browser.newPage({viewport});page.setDefaultTimeout(5000);console.log("PAGE",component,viewport.width);let hits=0,allow=false;const urls=[];const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://test.local/**',async route=>{
  const u=new URL(route.request().url());if(u.pathname==='/' )return route.fulfill({contentType:'text/html',body:'<style>body{margin:0}img{max-width:100%;width:300px}button{max-width:100%}.result{height:200px}</style><div id="root"></div><script src="/bundle.js"></script>'});
  if(u.pathname==='/bundle.js')return route.fulfill({contentType:'application/javascript',body:code});
  hits++;urls.push(u.pathname+u.search);
  return allow?route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="green"/></svg>'}):route.fulfill({status:503,body:'temporary failure'});
 });
 await page.clock.install();await page.goto('http://test.local/',{waitUntil:'domcontentloaded',timeout:10000});console.log('LOADED');await page.waitForFunction(()=>typeof window.swap==='function');
 await page.locator('img').dispatchEvent('error');await page.locator('img').dispatchEvent('error');
 await page.clock.runFor(1000);await page.waitForTimeout(25);
 if(false){await page.clock.runFor(2500);await page.waitForTimeout(25);await page.clock.runFor(2500);}else{await page.clock.runFor(1000);await page.waitForTimeout(25);await page.clock.runFor(5000);}
 await page.waitForTimeout(30);
 await page.getByRole('button',{name:locales.mediaRecovery.reload,exact:true}).waitFor({timeout:3000});
 assert.equal(hits,3,component+' retry cap');assert.ok(urls.every(u=>u==='/asset.png?sig=keep'));
 allow=true;await page.getByRole('button',{name:locales.mediaRecovery.reload,exact:true}).focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>{const i=document.querySelector('img');return i&&i.complete&&i.naturalWidth>0;});
 assert.equal(await page.getByRole('button',{name:locales.mediaRecovery.reload,exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(await page.locator('button button').count(),0);
 // Failed old resource cannot retry after URL replacement or unmount.
 await page.locator('img').dispatchEvent('error');await page.evaluate(()=>window.swap());await page.waitForFunction(()=>document.querySelector('img')?.getAttribute('src')==='/new.png?sig=keep');
 const before=hits;await page.clock.runFor(10000);assert.ok(hits<=before+1);
 await page.locator('img').dispatchEvent('error');await page.evaluate(()=>window.hide());const after=hits;await page.clock.runFor(10000);assert.equal(hits,after);
 assert.deepEqual(errors,[]);console.log('PASS',path.basename(root),component,viewport.width,'bounded reload/signed URL/manual keyboard/source change/unmount/no overflow');await page.close();
 }}}finally{await browser.close();esbuild.stop();}
})().catch(e=>{console.error(e);process.exitCode=1;});
