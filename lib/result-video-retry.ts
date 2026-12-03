export type VideoSource = {url:string; stage:'stored'|'provider'|'proxy'};
export function videoSources(preview:string, stored:string):VideoSource[] {
 const primary=stored || preview;
 const sources:VideoSource[]=[{url:primary,stage:stored?'stored':'provider'}];
 if(preview && preview!==primary)sources.push({url:preview,stage:'provider'});
 try {
  // Keep the server proxy allowlist; never rewrite or append to signed URLs.
  const origin = new URL(primary).origin;
  if ([process.env.NEXT_PUBLIC_STORAGE_DOMAIN, 'https://pub-493b48089f3141ea8218e87f9282f46d.r2.dev'].filter(Boolean).includes(origin))
   sources.push({url:`/api/video-proxy?url=${encodeURIComponent(primary)}`,stage:'proxy'});
 }catch{}
 return sources;
}
export function videoFailureCode(stage:VideoSource['stage'],code:number) {
  const kind=({1:'aborted',2:'network',3:'decode',4:'unsupported'} as Record<number,string>)[code] || 'unknown';
  return `video_media_load_failed_${stage}_${kind}`;
}
// One delayed switch per source, then one reload of the final source. No POSTs.
export function createVideoRetry(count:number,reload:(attempt:number)=>void,exhausted:()=>void,
  schedule:typeof setTimeout=setTimeout,cancel:typeof clearTimeout=clearTimeout) {
  let attempt=0,stopped=false,terminal=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const clear=()=>{if(timer!==undefined)cancel(timer);timer=undefined;};
  return {
    failed(){
      if(stopped || terminal || timer!==undefined)return;
      if(attempt>=count){terminal=true;exhausted();return;}
      timer=schedule(()=>{timer=undefined;if(!stopped && !terminal)reload(++attempt);},attempt===0?2000:5000);
    },
    succeeded(){if(stopped || terminal)return false;clear();return true;},
    stop(){stopped=true;clear();},
  };
}
