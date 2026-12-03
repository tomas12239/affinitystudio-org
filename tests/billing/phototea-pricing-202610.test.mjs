import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read = path => fs.readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports = {};
vm.runInNewContext(compile(read('lib/payment/catalog.ts')), {exports});
const expected = [[1490,500],[3990,1500],[7990,5000],[8940,6000],[23940,18000],[47940,60000],[2000,500],[5000,3000],[10000,10000],[20000,250000]];
test('ten offers have exact requested prices and credits, with 50 percent annual savings', () => {
 const products = exports.PAYMENT_PRODUCTS;
 assert.equal(products.length, 10);
 products.forEach((p,i)=>{assert.equal(p.amount,expected[i][0]);assert.equal(p.credits,expected[i][1]);assert.equal(p.currency,'usd');});
 for(let i=0;i<3;i++){assert.equal(products[i+3].amount,products[i].amount*6);assert.equal(products[i+3].credits,products[i].credits*12);assert.equal(products[i+3].interval,'year');}
 const copy=JSON.parse(read('i18n/messages/en.json')).pricing.plans;
 products.forEach((p,i)=>assert.equal(copy[i].price,`$${(p.amount/(p.interval==='year'?1200:100)).toFixed(2)}`));
});
const route = ts.createSourceFile('route.ts',read('app/api/anyway/webhook/route.ts'),ts.ScriptTarget.Latest,true);
const names=['payloadProductId','assertOrderMatches','handleSubscriptionEvent'];
const functions=route.statements.filter(n=>ts.isFunctionDeclaration(n)&&names.includes(n.name?.text)).map(n=>n.getText(route)).join('\n');
const oldOrder={payment_provider:'anyway',product_id:'starter_monthly',anyway_product_id:'old-product',amount:2990,credits:1100,currency:'usd'};
let updated=false;
const context={getAnywayProductConfig:()=>({productId:'new-product'}),assertAnywayOrganization:()=>{},findOrderBySubId:async()=>oldOrder,normalizeAnywaySubscriptionEventTime:()=> '2026-10-13',lifecycle:()=> 'active',unixSeconds:()=>1,expiry:()=> '2026-11-13',updateLatestOrderSubscriptionLifecycle:async()=>{updated=true;}};
vm.createContext(context);vm.runInContext(compile(functions),context);
test('old payments validate the saved product and amount, not the new catalog mapping',()=>{
 context.assertOrderMatches(oldOrder,{currency:'usd',amountCents:2990,productId:'old-product'});
 assert.throws(()=>context.assertOrderMatches(oldOrder,{currency:'usd',amountCents:1490,productId:'new-product'}),/amount mismatch/);
 assert.throws(()=>context.assertOrderMatches(oldOrder,{currency:'usd',amountCents:2990,productId:'new-product'}),/product mismatch/);
});
test('old subscription lifecycle keeps its original price and provider product',async()=>{
 await context.handleSubscriptionEvent('subscription.updated',{subscriptionId:'sub-old',product:{id:'old-product'},amountCents:2990,currency:'usd'},'event','2026-10-13');assert.equal(updated,true);
 await assert.rejects(context.handleSubscriptionEvent('subscription.updated',{subscriptionId:'sub-old',product:{id:'old-product'},amountCents:1490},'event','2026-10-13'),/amount mismatch/);
});

test('runtime and env example use all ten verified Anyway products', () => {
 const mapping = JSON.parse(read('docs/billing/anyway-products-202610.json'));
 const runtimeLine = read('wrangler.jsonc').split('\n').find(line=>line.includes('"ANYWAY_PRODUCT_LINKS":'));
 const runtime = JSON.parse(JSON.parse(runtimeLine.slice(runtimeLine.indexOf(':')+1).trim().replace(/,$/,'')));
 const example = JSON.parse(read('.env.example').split('\n').find(line=>line.startsWith('ANYWAY_PRODUCT_LINKS = ')).split("'")[1]);
 assert.deepEqual(runtime,mapping); assert.deepEqual(example,mapping);
 assert.deepEqual(Object.keys(mapping).sort(),Array.from(exports.PAYMENT_PRODUCTS,p=>p.product_id).sort());
 assert.equal(new Set(Object.values(mapping).map(p=>p.productId)).size,10);
 assert.equal(new Set(Object.values(mapping).map(p=>p.paymentLinkUrl)).size,10);
});
