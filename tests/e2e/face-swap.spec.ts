import { expect, test, type Page } from "@playwright/test";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwWNAAAAKEAWEzH/5eAAAAAElFTkSuQmCC", "base64");
async function open(page: Page) {
  await page.addLocatorHandler(page.getByRole("dialog").filter({hasText: "Enterprise members"}), async dialog => {
    await dialog.getByRole("button", {name: "Close", exact: true}).click();
  });
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({necessary:true,analytics:false,marketing:false}));
  });
  await page.route("**/api/auth/session", r => r.fulfill({json:{user:{id:"qa-face",email:"qa@example.com",name:"QA"},expires:"2099-01-01T00:00:00Z"}}));
  await page.route("**/api/get-user-info", r => r.fulfill({json:{code:0,data:{uuid:"qa-face",email:"qa@example.com",nickname:"QA",credits:{left_credits:100,is_recharged:true}}}}));
  await page.route("**/api/get-user-credits", r => r.fulfill({json:{code:0,data:{left_credits:100,is_recharged:true}}}));
  await page.route("**/api/update-user-source", r => r.fulfill({json:{code:0}}));
  await page.route("**/api/generate-batch",r=>r.fulfill({json:{success:true,batch_id:"qa-swap-batch"}}));
  let upload = 0;
  await page.route("**/api/upload-generation-images/", r => r.fulfill({json:{success:true,image_urls:[`https://fixtures.example.com/input-${++upload}.png`]}}));
  await page.route("**/__qa__/face-swap.png", r => r.fulfill({contentType:"image/png",body:png}));
  await page.goto("/");
}
async function images(page: Page) {
  await page.getByRole("tab", {name:"Face Swap",exact:true}).click();
  const panel=page.locator('[data-face-swap]');
  await panel.getByLabel("Original photo", {exact:true}).setInputFiles({name:"original.png",mimeType:"image/png",buffer:png});
  await expect(panel.getByLabel("Face reference", {exact:true})).toBeEnabled();
  await panel.getByLabel("Face reference", {exact:true}).setInputFiles({name:"reference.png",mimeType:"image/png",buffer:png});
  await expect(panel.getByRole("button", {name:"Swap face",exact:true})).toBeEnabled();
  return panel;
}
test.describe("default gallery group", () => {
  test.use({timezoneId:"Asia/Tokyo", locale:"ja-JP"});
  test("keeps Free AI Image in the first entry",async({page})=>{
    await open(page);
    await expect(page.locator('[data-home-generator-tabs]').getByRole('tab').first()).toContainText(/Free AI Image/i);
    await expect(page.getByRole('tab',{name:'Face Swap',exact:true})).toHaveCount(0);
  });
});
test.describe("non-default gallery group", () => {
  test.use({timezoneId:"Europe/Paris", locale:"fr-FR"});
  test("compact uploads stay in one row and tolerate translated font/span wrappers", async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await open(page);
    await page.getByRole('tab', {name:'Face Swap', exact:true}).click();
    const panel = page.locator('[data-face-swap]');
    await expect(panel.locator('[data-face-swap-upload]')).toHaveCount(2);
    const boxes = await panel.locator('[data-face-swap-upload]').evaluateAll(nodes => nodes.map(node => {
      const {x,y,width,height} = node.getBoundingClientRect(); return {x,y,width,height};
    }));
    expect(boxes).toHaveLength(2);
    expect(boxes[0].y).toBe(boxes[1].y);
    expect(boxes[0].x + boxes[0].width).toBeLessThanOrEqual(boxes[1].x);
    expect(boxes[0].height).toBeLessThanOrEqual(144);
    await panel.locator('span').evaluateAll(nodes => nodes.forEach(node => {
      if (node.children.length) return;
      const font = document.createElement('font'), span = document.createElement('span');
      span.textContent = node.textContent; font.append(span); node.replaceChildren(font);
    }));
    await panel.getByRole('radio', {name:'4', exact:true}).check();
    await expect(panel.getByText('80 credits total · 20 per image')).toBeVisible();
    await images(page);
    await panel.getByRole('button', {name:'Remove Original photo', exact:true}).click();
    await expect(panel.getByRole('button', {name:'Swap face', exact:true})).toBeDisabled();
    await panel.getByRole('radio', {name:'2', exact:true}).check();
    await expect(panel.getByText('40 credits total · 20 per image')).toBeVisible();
    await expect(panel.getByRole('radio', {checked:true})).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
  test("replaces the free entry; quantity, partial refund, download and retry stay isolated",async({page})=>{
    const bodies: any[]=[]; const unexpected:string[]=[];
    await page.route("**/api/generate-image",r=>{unexpected.push(r.request().url());return r.fulfill({status:500,json:{}});});
    await page.route("**/api/image-generation-status?**",r=>{unexpected.push(r.request().url());return r.fulfill({status:500,json:{}});});
    await page.route("**/api/face-swap/generate",async r=>{
      const body=r.request().postDataJSON();bodies.push(body);
      await new Promise(resolve=>setTimeout(resolve,200));
      await r.fulfill({json:{success:true,generation_id:body.client_request_id}});
    });
    await page.route("**/api/face-swap/status?**",r=>{
      const id=new URL(r.request().url()).searchParams.get('generation_id');
      const failed=id===bodies[0]?.client_request_id;
      return r.fulfill({json:{success:true,data:{uuid:id,status:failed?'failed':'completed',refund_status:failed?'succeeded':'none',
        generated_image_url:failed?'':'/__qa__/face-swap.png',error_code:failed?'generation_failed_refunded':undefined}}});
    });
    await open(page);const panel=await images(page);
    await expect(page.locator('[data-home-generator-tabs]').getByRole('tab').first()).toHaveText('Face Swap');
    await expect(page.getByRole('tab',{name:/Free AI Image/i})).toHaveCount(0);
    await expect(panel.getByRole('combobox')).toHaveCount(0);
    await panel.getByRole('radio', {name:'2', exact:true}).check();
    await expect(panel.getByText('40 credits total · 20 per image')).toBeVisible();
    const generate=panel.getByRole('button',{name:'Swap face',exact:true});
    await generate.evaluate((el:HTMLButtonElement)=>{
      for(const span of el.querySelectorAll('span')) {const font=document.createElement('font');font.textContent=span.textContent;span.replaceChildren(font);}
      el.click();el.click();
    });
    await expect(panel.getByText('Credits for this image have been returned.')).toBeVisible();
    await expect(panel.getByRole('button',{name:'Download',exact:true})).toBeVisible();
    expect(bodies).toHaveLength(2);expect(new Set(bodies.map(b=>b.client_request_id)).size).toBe(2);
    for(const [index,body] of bodies.entries()){expect(body.model).toBe('face-swap');expect(body.imageUrls).toHaveLength(2);expect(body.batch_id).toBe('qa-swap-batch');expect(body.batch_index).toBe(index+1);}
    await panel.getByRole('radio', {name:'1', exact:true}).check();
    await panel.getByRole('button',{name:'Swap face',exact:true}).click();
    await expect(panel.locator('img[src="/__qa__/face-swap.png"]')).toBeVisible();
    expect(bodies).toHaveLength(3);expect(bodies[2].client_request_id).not.toBe(bodies[0].client_request_id);
    expect(unexpected).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.activeElement?.tagName)).not.toBe('INPUT');
    await expect(page.locator('head title')).not.toBeEmpty();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content',/.+/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href',/phototea/);
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0);
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).not.toContain('noindex');
  });
  test('lost response is resumed with the same request ID, and no model selector exists',async({page})=>{
    const bodies:any[]=[];
    await page.route('**/api/face-swap/generate',r=>{
      const body=r.request().postDataJSON();bodies.push(body);
      return bodies.length===1?r.abort('failed'):r.fulfill({json:{success:true,generation_id:body.client_request_id}});
    });
    await page.route('**/api/face-swap/status?**',r=>bodies.length<2?r.fulfill({status:404,json:{success:false,error:'record_not_found'}}):r.fulfill({json:{success:true,data:{uuid:bodies[0].client_request_id,status:'completed',generated_image_url:'/__qa__/face-swap.png'}}}));
    await open(page);const panel=await images(page);
    await panel.getByRole('button',{name:'Swap face',exact:true}).click();
    await panel.getByRole('button',{name:'Check / resume request',exact:true}).click();
    await expect(panel.getByRole('button',{name:'Download',exact:true})).toBeVisible();
    expect(bodies).toHaveLength(2);expect(bodies[1]).toEqual(bodies[0]);
    await expect(panel.getByRole('combobox')).toHaveCount(0);
  });
  test('current batch uses square loading, retryable images, preview and batch download',async({page})=>{
    const bodies:any[]=[];let done=false,downloads=0;
    await page.route('**/api/face-swap/generate',r=>{const body=r.request().postDataJSON();bodies.push(body);return r.fulfill({json:{success:true,generation_id:body.client_request_id}});});
    await page.route('**/api/face-swap/status?**',r=>r.fulfill({json:{success:true,data:{uuid:new URL(r.request().url()).searchParams.get('generation_id'),status:done?'completed':'processing',generated_image_url:done?'/__qa__/face-swap.png':null}}}));
    page.on('request',r=>{if(r.url().endsWith('/__qa__/face-swap.png')&&r.resourceType()==='fetch')downloads++;});
    await open(page);const panel=await images(page);await panel.getByRole('radio',{name:'2',exact:true}).check();
    await panel.getByRole('button',{name:'Swap face',exact:true}).click();
    await expect.poll(()=>bodies.length).toBe(2);
    await expect(panel.locator('.aspect-square')).toHaveCount(2);
    await expect(panel.locator('.aspect-square').first()).toBeVisible();
    const size=await panel.locator('.aspect-square').first().boundingBox();expect(Math.abs(size!.width-size!.height)).toBeLessThan(2);
    await expect(panel.getByRole('button',{name:'Working…',exact:true})).toBeDisabled();
    done=true;await expect(panel.getByRole('button',{name:'Download all',exact:true})).toBeVisible();
    await panel.getByRole('button',{name:'Preview image 1',exact:true}).click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
    const bounds=await dialog.boundingBox();expect(bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);await page.keyboard.press('Escape');
    await panel.getByRole('button',{name:'Download all',exact:true}).click();await expect.poll(()=>downloads).toBe(2);
    expect(bodies).toHaveLength(2);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

});
