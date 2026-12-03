import {expect,test} from '@playwright/test';

test.use({locale:'en-US',timezoneId:'Asia/Kolkata'});
test.beforeEach(async({page})=>{
  await page.addInitScript(()=>{
    sessionStorage.setItem('seedimagine_anonymous_onboarding_v1_seen','1');
    sessionStorage.setItem('seedimagine_new_user_gift_dismissed_session','1');
    localStorage.setItem('nbp_pricing_modal_last_shown',String(Date.now()));
    localStorage.setItem('cookie-consent',JSON.stringify({necessary:true,analytics:false,marketing:false}));
  });
  await page.route('**/api/auth/session**',r=>r.fulfill({json:{}}));
  await page.route('**/api/huggingface/oauth/status**',r=>r.fulfill({json:{connected:false,configured:true}}));
  await page.route('**/api/free-image-limit',r=>r.fulfill({json:{success:true,requires_review:true}}));
  await page.addLocatorHandler(page.getByRole('dialog').filter({hasText:'Enterprise members'}),async dialog=>{
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
  });
});
for(const blocked of [false,true]) {
  test(`free images ${blocked?'remain hidden on review failure':'appear only after output approval'}`,async({page})=>{
    const submissions:string[]=[];let statusCalls=0;let externalCalls=0;
    await page.route(/https:\/\/.*(?:hf\.space|huggingface\.co)\//,r=>{externalCalls++;return r.abort();});
    await page.route('**/api/free-image/generate',async r=>{
      submissions.push(r.request().headers()['x-generation-request-id']);
      expect(r.request().headers()['x-video-browser-timezone']).toMatch(/^Asia\/(?:Kolkata|Calcutta)$/);
      return r.fulfill({json:{success:true,generation_id:'reviewed-task',status:'moderating'}});
    });
    await page.route('**/api/free-image/status?**',async r=>{
      statusCalls++;
      if(statusCalls===1) return r.fulfill({status:202,json:{success:true,generation_id:'reviewed-task',status:'moderating'}});
      return blocked ? r.fulfill({status:503,json:{success:false,error:'content_moderation_unavailable'}})
        : r.fulfill({json:{success:true,imageUrl:'/imgs/meigen/15-bougainvillea-summer.jpg',modelId:'zimage'}});
    });
    const resolved=page.waitForResponse(r=>r.request().method()==='POST' && !!r.request().headers()['next-action']);
    await page.goto('/',{waitUntil:'domcontentloaded'});
    expect((await resolved).status()).toBe(200);
    await page.getByRole('tab',{name:'Free AI Image',exact:true}).click();
    await expect(page.locator('#free-image-hf-connection [data-hf-connect-button]')).toBeEnabled({timeout:30000});
    expect(await page.title()).not.toBe('');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content',/.+/);
    expect(new URL((await page.locator('link[rel="canonical"]').getAttribute('href'))!).pathname).toBe('/');
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0);
    const prompt=page.getByPlaceholder('Describe the image you want to generate...');
    await prompt.fill('A calm mountain lake');
    const button=page.getByRole('button',{name:'Generate Image',exact:true});
    await button.evaluate(el=>{for(const span of el.querySelectorAll('span')){const font=document.createElement('font');font.textContent=span.textContent;span.replaceChildren(font);}});
    await button.click();
    await expect.poll(()=>statusCalls).toBeGreaterThan(0);
    await expect(page.getByRole('img',{name:'A calm mountain lake',exact:true})).toHaveCount(0);
    await expect(button).toBeEnabled({timeout:20000});
    await expect(page.getByRole('img',{name:'A calm mountain lake',exact:true})).toHaveCount(blocked?0:1);
    expect(submissions).toHaveLength(1);expect(externalCalls).toBe(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(['INPUT','TEXTAREA']).not.toContain(await page.evaluate(()=>document.activeElement?.tagName));
  });
}
