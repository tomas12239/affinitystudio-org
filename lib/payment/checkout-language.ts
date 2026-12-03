export function normalizeCheckoutLanguageContext(cookieValue: string | undefined, acceptLanguage: string | null, country: string | null) {
  let input: Record<string, unknown> = {};
  try { const value=JSON.parse(decodeURIComponent(cookieValue||'{}')); if(value && typeof value==='object' && !Array.isArray(value))input=value; } catch {}
  const languages=Array.isArray(input.browser_languages)?input.browser_languages:[];
  const browser_languages=languages.filter((v):v is string=>typeof v==='string'&&/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v)).slice(0,10);
  let timezone: string | undefined;
  if(typeof input.timezone==='string' && input.timezone.length<=80)try{new Intl.DateTimeFormat('en',{timeZone:input.timezone});timezone=input.timezone;}catch{}
  const offset=input.timezone_offset_minutes;
  return {browser_languages:browser_languages.length?browser_languages:undefined,accept_language:acceptLanguage?.slice(0,512)||undefined,
    country:country&&/^[A-Z]{2}$/.test(country)&&!['XX','ZZ'].includes(country)?country:undefined,timezone,
    timezone_offset_minutes:typeof offset==='number'&&Number.isInteger(offset)&&Math.abs(offset)<=840?offset:undefined};
}
export function mergeCheckoutLanguage(detail:string|undefined,context:Record<string,unknown>){
  let value:Record<string,unknown>={};
  try{const parsed=JSON.parse(detail||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))value=parsed;}catch{}
  return JSON.stringify({...value,analytics_context:{...(value.analytics_context as Record<string,unknown>||{}),...Object.fromEntries(Object.entries(context).filter(([,v])=>v!==undefined))}});
}
