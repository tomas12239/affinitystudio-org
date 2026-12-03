"use client";
import {useEffect,useRef,useState} from 'react';
import {useTranslations,useLocale} from 'next-intl';
import {useRouter} from 'next/navigation';
import {pendingGenerations,forgetGeneration,type PendingGeneration} from '@/lib/pending-generation';
import {recoverVideoSubmission} from '@/lib/video-submission-recovery';
export function SubmissionRecovery({owner,kind}:{owner?:string;kind:'image'|'video'}) {
 const t=useTranslations('submissionRecovery'),locale=useLocale(),router=useRouter();
 const [rows,setRows]=useState<PendingGeneration[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const current=useRef(owner);current.current=owner;
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>{
  const sync=()=>setRows(owner?pendingGenerations(owner,false).filter(r=>r.kind===kind):[]);
  sync();setBusy(false);setMessage('');window.addEventListener('generation-recovery-changed',sync);
  return()=>{controller.current?.abort();window.removeEventListener('generation-recovery-changed',sync);};
 },[owner,kind]);
 async function resume(record:PendingGeneration){
  if(busy)return;setBusy(true);setMessage('');
  const abort=new AbortController();controller.current=abort;
  try {
   const response=await recoverVideoSubmission(record.endpoint,record.id,abort.signal);
   if(abort.signal.aborted || current.current!==record.owner)return;
   const result=await response?.json();
   const id=result?.generation_id || result?.task_id || result?.taskId;
   if(result?.success && id){forgetGeneration(record);router.push(`/create/?media=all&task=${encodeURIComponent(id)}`);}
   else if(response && ((response.status>=400 && response.status<500) || (response.status===200 && result?.success===false && result.error))){forgetGeneration(record);setMessage(t('rejected'));}
   else setMessage(t('pending'));
  }finally{if(!abort.signal.aborted && current.current===record.owner)setBusy(false);}
 }
 if(!rows.length && !message)return null;
 return <aside className="relative z-30 my-3 rounded-xl border border-border bg-background p-4 text-sm text-foreground" role="status">
  {rows.length>0 && <p><span>{t('pending')}</span></p>}
  {message && <p><span>{message}</span></p>}
  {rows.map(record=><div key={record.id} className="flex flex-wrap gap-3">
   <button type="button" disabled={busy} className="min-h-11 underline disabled:opacity-50" onClick={()=>void resume(record)}><span>{busy?t('checking'):t('check')}</span></button>
   <button type="button" disabled={busy} className="min-h-11 underline disabled:opacity-50" onClick={()=>{if(window.confirm(t('stopWarning')))forgetGeneration(record);}}><span>{t('stop')}</span></button>
  </div>)}
 </aside>;
}
