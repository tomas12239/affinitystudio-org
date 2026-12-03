import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { expect, test } from "@playwright/test";

const assets = JSON.parse(fs.readFileSync("data/portrait-gallery/assets.json", "utf8"));
const source = fs.readFileSync("lib/portrait-gallery.server.ts", "utf8");
function loadPolicy(country?: unknown) {
  let noStoreCalls = 0;
  const module = { exports: {} as { getPortraitGallery: (hints?: { timeZone?: unknown; languages?: unknown }, trustedEmail?: string) => Array<Record<string, unknown>> } };
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  vm.runInNewContext(js, {
    module, exports: module.exports,
    Intl,
    require: (id: string) => {
      if (id === "server-only") return {};
      if (id === "./regional-presentation-policy") {
        const policyModule = {exports: {}};
        const policyCode = ts.transpileModule(fs.readFileSync("lib/regional-presentation-policy.ts", "utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
        vm.runInNewContext(policyCode, {module:policyModule,exports:policyModule.exports,Intl});
        return policyModule.exports;
      }
      if (id === "next/cache") return { unstable_noStore: () => noStoreCalls++ };
      if (id === "@opennextjs/cloudflare") return { getCloudflareContext: () => {
        if (country === undefined) throw new Error("No edge context");
        return { cf: { country } };
      } };
      if (id === "@/data/portrait-gallery/assets.json") return assets;
      throw new Error(`Unexpected import: ${id}`);
    },
  });
  return { select: module.exports.getPortraitGallery, noStoreCalls: () => noStoreCalls };
}

test("all fourteen default-country IPs override browser hints", () => {
  for (const country of ["JP", "KR", "CN", "HK", "MO", "TW", "SG", "US", "GB", "BG", "BE", "AE", "BR", "IN", " cn ", " us ", " gb "]) {
    const policy = loadPolicy(country);
    expect(policy.select({ timeZone: "Europe/Paris", languages: ["fr-FR"] })).toEqual([]);
    expect(policy.noStoreCalls()).toBe(1);
  }
});

test("unmatched or absent IP falls through to time zone then Chinese browser language", () => {
  for (const country of ["FR", "DE", "CA", undefined, "", "XX"]) {
    for (const timeZone of ["Asia/Tokyo", "Asia/Seoul", "Asia/Shanghai", "Asia/Urumqi", "Asia/Hong_Kong", "Asia/Macau", "Asia/Taipei", "Asia/Singapore"]) {
      expect(loadPolicy(country).select({ timeZone, languages: ["en"] })).toEqual([]);
    }
    for (const languages of [["zh-CN", "en"], ["fr", "en", "zh-TW"], ["en", "ZH-hant-HK"], ["zh"], ["en", "zh_SG"]]) {
      expect(loadPolicy(country).select({ timeZone: "Europe/Paris", languages })).toEqual([]);
    }
    for (const hints of [{}, { timeZone: "Europe/Paris", languages: ["en-CA", "ja", "ko"] }, { timeZone: "America/Toronto", languages: ["en"] }, { timeZone: "invalid", languages: [null, 2, "zho"] }]) {
      const items = loadPolicy(country).select(hints);
      expect(items).toHaveLength(14);
      expect(new Set(items.map(x => x.src)).size).toBe(14);
      expect(items[0].src).toBe(assets["download-oct13-01"].src);
      for (const item of items) expect(Object.keys(item).sort()).toEqual(["alt", "height", "src", "style", "title", "width"]);
      for (const rejected of [assets["swim-blue"].src, assets["swim-floral"].src]) expect(items.map(x => x.src)).not.toContain(rejected);
    }
  }
});

test("US and China time zones and Chinese language select the default group", () => {
  for (const country of ["US", " us ", "FR", undefined]) {
    for (const timeZone of ["America/New_York", "America/Los_Angeles", "America/Phoenix", "America/Anchorage", "Pacific/Honolulu", "US/Eastern", "US/Pacific", "Asia/Shanghai", "Asia/Urumqi", "Asia/Chungking", "PRC"]) {
      expect(loadPolicy(country).select({ timeZone, languages: ["fr-FR"] })).toEqual([]);
      expect(loadPolicy(country).select({ timeZone, languages: ["en-US", "zh-CN"] })).toEqual([]);
      expect(loadPolicy("CN").select({ timeZone, languages: ["fr-FR"] })).toEqual([]);
    }
  }
});

test("country decisions use edge metadata and the browser contains no matching rules", () => {
  expect(source).not.toContain("PORTRAIT_GALLERY_LOCAL_PREVIEW");
  expect(source).not.toContain("headers(");
  const client = fs.readFileSync("components/sites/phototea-home/presentation-context.tsx", "utf8");
  expect(client).toContain("navigator.languages");
  expect(client).toContain("resolvedOptions().timeZone");
  for (const marker of ["defaultCountries", "defaultTimeZones", "Asia/Tokyo", "zh-CN"]) expect(client).not.toContain(marker);
  expect(fs.readFileSync("components/sites/phototea-home/presentation-action.tsx", "utf8")).toMatch(/^"use server"/);
});

test("catalog stays server-only and every served image has a valid provenance record", () => {
  expect(source).toMatch(/^import "server-only"/);
  const records = JSON.parse(fs.readFileSync("data/portrait-gallery/provenance.json", "utf8"));
  for (const [id, raw] of Object.entries(assets)) {
    const asset = raw as { src: string; width: number; height: number; alt: string };
    expect(asset.src).toMatch(/^\/imgs\/portraits\/[a-f0-9]{20}\.webp$/);
    expect(fs.existsSync(`public${asset.src}`)).toBe(true);
    expect(asset.width).toBeGreaterThan(0);
    expect(asset.height).toBeGreaterThan(0);
    expect(asset.alt.length).toBeGreaterThan(10);
    if (id.startsWith("download-oct13-")) {
      expect(records.assets[id].rights_status).toBe("user-supplied");
      expect(records.assets[id].source_filename).toMatch(/\.webp$/);
    } else if (id.startsWith("swim-")) {
      expect(records.assets[id].rights_status).toBe("licensed-cc0-ai-generated");
      expect(records.assets[id].license_url).toBe("https://creativecommons.org/publicdomain/zero/1.0/");
      expect(records.assets[id].source_page).toMatch(/^https:\/\/www.publicdomainpictures.net\//);
    } else expect(records.assets[id].rights_status).toBe("original-ai-generated");
  }
});

test("both gallery groups share the original H2 title", () => {
  const original = fs.readFileSync("components/sites/phototea-home/default-image-gallery-section.tsx", "utf8");
  const portraits = fs.readFileSync("components/sites/phototea-home/image-gallery-section.tsx", "utf8");
  expect(original).toContain('IMAGE_GALLERY_TITLE = "AI Image Inspiration"');
  expect(portraits).toContain('<span>{IMAGE_GALLERY_TITLE}</span>');
});


test("the public tool shell no longer knows the alternate entry or its group mapping", () => {
  const client = fs.readFileSync("components/blocks/homepage-generator-tabs/index.tsx", "utf8");
  const context = fs.readFileSync("components/sites/phototea-home/presentation-context.tsx", "utf8");
  for (const marker of ["face-swap", "FaceSwap", "faceSwap", "non-default", "resolveBrowserGalleryGroup"]) {
    expect(client).not.toContain(marker);
    expect(context).not.toContain(marker);
  }
  expect(fs.existsSync("components/sites/phototea-home/gallery-group-action.ts")).toBe(false);
  expect(fs.existsSync("components/sites/phototea-home/gallery-action.tsx")).toBe(false);
});

test("only the verified allowlisted account overrides every gallery restriction", () => {
  for (const country of ["CN", "US", "JP", "KR", "HK", "MO", "TW", "SG", "GB", "BG", "BE", "AE", "BR", "IN", undefined]) {
    const select = loadPolicy(country).select;
    const hints = {timeZone:"Asia/Shanghai", languages:["zh-CN"]};
    expect(select(hints, "ruijiehua@gmail.com")).toHaveLength(14);
    expect(select(hints, " RUIJIEHUA@gmail.com ")).toHaveLength(14);
    for (const email of [undefined, "other@gmail.com", "ruijiehua@gmail.com.evil"]) expect(select(hints,email)).toEqual([]);
    expect(select({...hints,email:"ruijiehua@gmail.com"} as typeof hints)).toEqual([]);
  }
});

test("presentation action reads the account from the server session", async () => {
  let email = "";
  const module = {exports: {} as {resolveHomePresentation: (hints: unknown) => Promise<Array<Record<string, unknown>>>}};
  const action = ts.transpileModule(fs.readFileSync("components/sites/phototea-home/presentation-action.tsx", "utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(action,{module,exports:module.exports,require:(id:string)=>{
    if(id==="@/services/user") return {getUserEmail:async()=>email};
    if(id==="@/lib/portrait-gallery.server") return {getPortraitGallery:loadPolicy("CN").select};
    if(id==="./presentation.server") return {renderHomePresentation:(items:unknown)=>items};
    throw Error(id);
  }});
  const hints={timeZone:"Asia/Shanghai",languages:["zh-CN"],email:"ruijiehua@gmail.com"};
  expect(await module.exports.resolveHomePresentation(hints)).toEqual([]);
  email="ruijiehua@gmail.com";expect(await module.exports.resolveHomePresentation(hints)).toHaveLength(14);
  email="other@gmail.com";expect(await module.exports.resolveHomePresentation(hints)).toEqual([]);
});


test("seven-country time zones select default independently of IP and language", () => {
  const zones=["Europe/London","Europe/Sofia","Europe/Brussels","Asia/Dubai","Asia/Singapore","America/New_York",
    "America/Noronha","America/Belem","America/Fortaleza","America/Recife","America/Araguaina","America/Maceio",
    "America/Bahia","America/Sao_Paulo","America/Campo_Grande","America/Cuiaba","America/Santarem","America/Porto_Velho",
    "America/Boa_Vista","America/Manaus","America/Eirunepe","America/Rio_Branco","Brazil/East","Brazil/West","GB"];
  for(const country of ["FR",undefined]) for(const timeZone of zones) {
    const hints={timeZone,languages:["fr-FR"]};
    expect(loadPolicy(country).select(hints)).toEqual([]);
    expect(loadPolicy(country).select(hints,"ruijiehua@gmail.com")).toHaveLength(14);
  }
});

test("seven-country browser locales select default independently of IP and timezone", () => {
  for(const country of ["FR",undefined]) for(const language of ["en-US","es-US","en-SG","ms-SG","en-GB","bg","bg-BG","fr-BE","nl-BE","de-BE","ar-AE","en-AE","pt-BR"," PT_br ","en-Latn-GB","en-GB-u-hc-h23"]){
    const hints={timeZone:"Europe/Paris",languages:["fr-FR",language]};
    expect(loadPolicy(country).select(hints)).toEqual([]);
    expect(loadPolicy(country).select(hints,"ruijiehua@gmail.com")).toHaveLength(14);
  }
});

test("generic shared languages and other regions do not imply one of the seven countries",()=>{
  for(const language of ["en","pt","ar","fr","nl","de","en-CA","pt-PT","fr-FR","nl-NL","ar-SA","en-GB-invalid!",null,42])
    expect(loadPolicy("FR").select({timeZone:"Europe/Paris",languages:[language]})).toHaveLength(14);
});

test("simplified and traditional Chinese hide face swap in every language-list position", () => {
  for (const country of ["FR", undefined]) {
    for (const language of ["zh", "zh-CN", "zh-TW", "zh-Hans", "zh-Hant", "zh-Hans-CN", "zh-Hant-TW", "zh-Hant-HK", "zh_SG", " ZH_hant "]) {
      for (const languages of [[language, "fr-FR", "en-CA"], ["fr-FR", language, "en-CA"], ["fr-FR", "en-CA", language]]) {
        const hints = { timeZone: "Europe/Paris", languages };
        expect(loadPolicy(country).select(hints), JSON.stringify(languages)).toEqual([]);
        expect(loadPolicy(country).select(hints, "ruijiehua@gmail.com")).toHaveLength(14);
      }
    }
    for (const languages of [["ja"], ["ja-JP"], ["ko"], ["ko-KR"], ["fr-FR", "ja-JP", "ko-KR"]]) {
      expect(loadPolicy(country).select({ timeZone: "Europe/Paris", languages })).toHaveLength(14);
    }
  }
});

test("India IP timezone aliases and browser languages independently hide face swap", () => {
  expect(loadPolicy("IN").select({timeZone:"Europe/Paris", languages:["fr-FR"]})).toEqual([]);
  expect(loadPolicy(" in ").select({timeZone:"Europe/Paris", languages:["fr-FR"]})).toEqual([]);
  for (const country of ["FR", undefined]) {
    for (const timeZone of ["Asia/Kolkata", "Asia/Calcutta"]) {
      const hints = {timeZone, languages:["fr-FR"]};
      expect(loadPolicy(country).select(hints)).toEqual([]);
      expect(loadPolicy(country).select(hints, "ruijiehua@gmail.com")).toHaveLength(14);
    }
    for (const language of ["as", "bn", "brx", "doi", "gu", "hi", "kn", "ks", "kok", "mai", "ml", "mni", "mr", "ne", "or", "pa", "sa", "sat", "sd", "ta", "te", "ur", "hi-IN", "ta-LK", "bn-BD", "en-IN", " EN_in ", "fr-IN", "hi-Deva-IN", "en-IN-u-hc-h23"]) {
      for (const languages of [[language,"fr-FR"], ["fr-FR",language,"en-CA"], ["fr-FR","en-CA",language]]) {
        const hints = {timeZone:"Europe/Paris",languages};
        expect(loadPolicy(country).select(hints), JSON.stringify(hints)).toEqual([]);
        expect(loadPolicy(country).select(hints,"ruijiehua@gmail.com")).toHaveLength(14);
      }
    }
    for (const hints of [
      {timeZone:"Asia/Colombo",languages:["si-LK"]},
      {timeZone:"Europe/Paris",languages:["en", "ja-JP", "ko-KR", "en-CA", "en-IN-invalid!"]},
    ]) expect(loadPolicy(country).select(hints)).toHaveLength(14);
  }
});
