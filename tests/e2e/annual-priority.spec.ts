import { test, expect, type Page } from "@playwright/test";
import { getPaymentProduct } from "../../lib/payment/catalog";
const plan = getPaymentProduct("starter_yearly")!;
const monthly = getPaymentProduct("starter_monthly")!;

async function setup(page: Page, pack = false) {
  const calls: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem("cookie-consent", JSON.stringify({necessary:true,analytics:false,marketing:false}));
  });
  await page.route("**/api/auth/session", r => r.fulfill({json:{user:{id:"annual-qa",email:"qa@example.com",name:"QA"},expires:"2099-01-01T00:00:00Z"}}));
  await page.route("**/api/get-user-info", r => r.fulfill({json:{code:0,data:{uuid:"annual-qa",email:"qa@example.com",nickname:"QA",credits:{left_credits:100,is_recharged:true}}}}));
  await page.route("**/api/get-user-credits", r => r.fulfill({json:{code:0,data:{left_credits:100,is_recharged:true}}}));
  await page.route("**/api/subscription/annual/offer", r => r.fulfill({json:{offer:{mode:"live",action:pack?"create_checkout":"upgrade_existing",subscriptionId:pack?"":"sub_fixture",quote:{id:"00000000-0000-4000-8000-000000000001",mode:pack?"purchase":"immediate",state:"quoted",effectiveAt:new Date().toISOString(),expiresAt:new Date(Date.now()+600000).toISOString(),dueToday:plan.amount,annualAmount:plan.amount,monthlyAmount:pack?0:monthly.amount,currency:plan.currency,annualCredits:plan.credits,savings:pack?0:monthly.amount*12-plan.amount}}}}));
  await page.route("**/api/checkout", async r => {calls.push("checkout");await r.fulfill({json:{code:0,data:{checkout_url:"/qa-annual-checkout"}}});});
  await page.route("**/qa-annual-checkout", r => r.fulfill({contentType:"text/html",body:"<h1>Mock annual Checkout</h1>"}));
  // Never use a real model call, source update or login mutation in these tests.
  for (const path of ["**/api/update-user-source", "**/api/generate*", "**/api/*/generate*"])
    await page.route(path, r => r.fulfill({json:{code:0}}));
  return calls;
}
const annual = (page: Page) => page.locator('[data-annual-dialog="true"]');
const hero = (page: Page) => page.locator('[data-annual-placement="hero"]').first();

test("eligible paid user gets annual campaign only, with mobile-safe total and close", async ({page}) => {
  await setup(page); await page.goto("/"); await expect(hero(page)).toBeVisible();
  await expect(annual(page)).toBeVisible({timeout:25000});
  await expect(page.locator('[role="dialog"]:visible')).toHaveCount(1);
  await expect(page.locator('[data-entry-campaign="true"]')).toHaveCount(0);
  await expect(annual(page)).toContainText((plan.amount/100).toFixed(2));
  await expect(annual(page)).toContainText(plan.credits.toLocaleString('en-US'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>document.activeElement?.tagName)).not.toMatch(/INPUT|TEXTAREA/);
  const button=annual(page).getByRole('button',{name:'Review annual switch',exact:true});
  const box=await button.boundingBox();expect(box?.height).toBeGreaterThanOrEqual(48);
  await annual(page).getByRole('button',{name:'Maybe later',exact:true}).click();
  await expect(annual(page)).toBeHidden();
  await page.reload();await expect(hero(page)).toBeVisible();
  await page.waitForTimeout(13000);await expect(annual(page)).toBeHidden();
});

test("other dialogs and cookie/generation blockers suppress annual; manual entry survives drafting", async ({page}) => {
  await setup(page);await page.goto('/');await expect(hero(page)).toBeVisible();
  await page.evaluate(()=>{const el=document.createElement('div');el.id='qa-priority';el.dataset.annualBlocking='true';el.textContent='Choose privacy options';document.body.append(el);});
  await page.waitForTimeout(13000);await expect(annual(page)).toBeHidden();
  await page.evaluate(()=>{document.querySelector('#qa-priority')?.remove();const el=document.createElement('textarea');el.id='qa-draft';document.body.append(el);});
  await page.locator('#qa-draft').fill('A creative draft');
  await page.locator('#qa-draft').blur();
  await page.waitForTimeout(13000);await expect(annual(page)).toBeHidden();
  await hero(page).getByRole('button').click();await expect(annual(page)).toBeVisible();
  await page.evaluate(()=>{const el=document.createElement('div');el.id='qa-other';el.setAttribute('role','dialog');el.textContent='Authentication';document.body.append(el);});
  await expect(annual(page)).toBeHidden();
});

test("credit pack copy has no monthly-renewal claim and translated button reaches checkout once", async ({page}) => {
  const calls=await setup(page,true);await page.goto('/');await expect(hero(page)).toBeVisible();
  await hero(page).getByRole('button').click();
  await expect(annual(page)).toBeVisible();
  await expect(annual(page)).not.toContainText('Monthly renewal stops');
  await expect(annual(page)).not.toContainText('compared with 12 monthly payments');
  await annual(page).getByRole('button',{name:'Review annual switch',exact:true}).click();
  const pay=annual(page).getByRole('button',{name:'Continue to annual checkout',exact:true});
  await pay.evaluate(el=>{for(const span of el.querySelectorAll('span')){const font=document.createElement('font');font.textContent=span.textContent;span.replaceChildren(font);}});
  await pay.click();await expect(page).toHaveURL(/qa-annual-checkout/);expect(calls).toEqual(['checkout']);
});

test("pricing page does not auto-open another conversion dialog", async ({page}) => {
  await setup(page);await page.goto('/pricing/');
  await page.waitForTimeout(14000);await expect(annual(page)).toBeHidden();
});


test("sign-in page never opens an annual or generic entry campaign", async ({page}) => {
  await setup(page); await page.goto("/auth/signin");
  await page.waitForTimeout(14000);
  await expect(annual(page)).toBeHidden();
  await expect(page.locator('[data-entry-campaign="true"]')).toHaveCount(0);
});
