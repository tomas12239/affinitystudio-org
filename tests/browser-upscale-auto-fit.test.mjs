import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const code = ts.transpileModule(readFileSync(new URL('../lib/browser-image-upscaler.ts', import.meta.url), 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
function moduleFor(width, height, navigator) {
  const exports = {}; const draws = []; let closed = 0;
  const context = {drawImage: (...args) => draws.push(args),fillRect() {}};
  const canvas = {width:0,height:0,getContext:()=>context,toBlob:(callback,type)=>callback(new Blob(['image'],{type}))};
  vm.runInNewContext(code, {exports,Blob,performance,navigator,document:{createElement:()=>canvas},createImageBitmap:async()=>({width,height,close:()=>closed++})});
  return {api:exports,canvas,draws,get closed(){return closed;}};
}
test('both real mobile failure sizes fit output budgets',()=>{
 const {api} = moduleFor(1,1);
 for (const [width,height,scale,cap] of [[4096,5120,2,36_000_000],[1242,2208,4,16_000_000]]) {
  const p=api.getBrowserUpscalePlan(width,height,scale,true);
  assert.ok(p.adjusted);assert.ok(p.actualScale>1);assert.ok(p.outputWidth*p.outputHeight<=cap);
  assert.ok(Math.abs(p.outputWidth/p.outputHeight-width/height)<0.001);
  console.log(`${width}x${height} ${scale}x -> ${p.outputWidth}x${p.outputHeight}`);
 }
});
test('ordinary images retain exact selected倍率 and side limits hold',()=>{
 const {api}=moduleFor(1,1);const p=api.getBrowserUpscalePlan(1000,500,4,true);
 assert.equal(p.outputWidth,4000);assert.equal(p.outputHeight,2000);assert.equal(p.adjusted,false);assert.equal(p.actualScale,4);
 const tall=api.getBrowserUpscalePlan(100,12000,2,true);assert.ok(tall.outputHeight<=8192);
 assert.throws(()=>api.getBrowserUpscalePlan(0,100,2,true),/Invalid/);
});
test('large image renders directly at bounded dimensions and closes bitmap',async()=>{
 const m=moduleFor(4096,5120);
 const result=await m.api.upscaleImageInBrowser(new Blob(['source']), 'png',2,{isMobile:true,fitLargeImages:true});
 assert.ok(result.adjusted);assert.equal(result.inputWidth,4096);assert.equal(result.inputHeight,5120);
 assert.equal(m.canvas.width,0);assert.equal(m.canvas.height,0);
 assert.equal(m.draws.length,1);assert.equal(m.draws[0][3],result.outputWidth);assert.equal(m.draws[0][4],result.outputHeight);
 assert.equal(m.closed,1);assert.ok(result.blob.size>0);
});
test('strict callers retain old rejection and still release bitmap',async()=>{
 const m=moduleFor(4096,5120);
 await assert.rejects(m.api.upscaleImageInBrowser(new Blob(['source']),'png',2),/too large/);
 assert.equal(m.closed,1);assert.equal(m.draws.length,0);
});
test('empty images fail before decode and low-memory desktops use one worker',async()=>{
 const m=moduleFor(1,1,{deviceMemory:4});
 await assert.rejects(m.api.upscaleImageInBrowser(new Blob([])),/SOURCE_IMAGE_EMPTY/);
 assert.equal(m.api.getBrowserUpscaleConcurrency(2,false,[{width:800,height:800}]),1);
});
