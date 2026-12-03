'use client';
import {useEffect,useRef,useState} from 'react';
import {useTranslations} from 'next-intl';
import {createVideoRetry,videoSources,videoFailureCode} from '@/lib/result-video-retry';
type Props={preview:string;stored:string;className?:string;poster?:string;onPlay?:()=>void;onReady?:()=>void;onFailure?:(code:string)=>void};
export function ResultVideo(props:Props){
  return <VideoResource key={`${props.preview}\n${props.stored}`} {...props}/>;
}
function VideoResource(props:Props){
  const [cycle,setCycle]=useState(0);
  return <VideoCycle key={cycle} {...props} restart={()=>setCycle(n=>n+1)}/>;
}
function VideoCycle({preview,stored,className,poster,onPlay,onReady,onFailure,restart}:Props & {restart:()=>void}){
  const t=useTranslations('mediaRecovery');
  const sources=useRef(videoSources(preview,stored)).current;
  const [attempt,setAttempt]=useState(0),[failed,setFailed]=useState(false);
  const current=useRef(0),active=useRef(false),notified=useRef(false),lastCode=useRef(0);
  const node=useRef<HTMLVideoElement>(null);
  const callbacks=useRef({onReady,onFailure});callbacks.current={onReady,onFailure};
  const retry=useRef<ReturnType<typeof createVideoRetry>|null>(null);
  const source=sources[Math.min(attempt,sources.length-1)];
  const ready=(token:number)=>{
    if(!active.current || token!==current.current)return;
    if(retry.current?.succeeded()===false)return;
    if(!notified.current){notified.current=true;callbacks.current.onReady?.();}
  };
  const error=(token:number,code:number)=>{
    if(!active.current || token!==current.current)return;
    notified.current=false;lastCode.current=code;retry.current?.failed();
  };
  useEffect(()=>{
    active.current=true;
    const controller=createVideoRetry(sources.length,next=>{
      current.current=next;notified.current=false;setAttempt(next);
    },()=>{
      setFailed(true);
      callbacks.current.onFailure?.(videoFailureCode(sources[Math.min(current.current,sources.length-1)].stage,lastCode.current));
    });
    retry.current=controller;
    return()=>{active.current=false;controller.stop();};
  },[sources]);
  useEffect(()=>{
    // Native cached events may fire before effects are installed.
    if(node.current?.error)error(attempt,node.current.error.code);
    else if(node.current && node.current.readyState>=3)ready(attempt);
  },[attempt]);
  return failed ? <div role="status" className="rounded-xl bg-muted p-4 text-center text-sm text-muted-foreground">
    <p>{t('videoFailed')}</p>
    <div className="flex flex-wrap items-center justify-center gap-4">
      <button type="button" className="min-h-11 font-bold text-primary underline underline-offset-2" onClick={restart}>{t('reloadVideo')}</button>
    </div>
  </div> : <video key={attempt} ref={node} className={className} poster={poster} onPlay={onPlay} controls playsInline preload="metadata" src={source.url}
    onError={event=>error(attempt,event.currentTarget.error?.code || 0)} onCanPlay={()=>ready(attempt)}/>;
}
