"use client";
import {useEffect} from 'react';
export default function CheckoutLanguageCapture(){
  useEffect(()=>{
    const capture=()=>{try{
      const context={browser_languages:Array.from(navigator.languages?.length?navigator.languages:[navigator.language]).slice(0,10),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,timezone_offset_minutes:-new Date().getTimezoneOffset()};
      document.cookie=`checkout_language=${encodeURIComponent(JSON.stringify(context))}; Path=/; SameSite=Lax; Max-Age=86400${location.protocol==='https:'?'; Secure':''}`;
    }catch{}};
    capture();window.addEventListener('languagechange',capture);return()=>window.removeEventListener('languagechange',capture);
  },[]);
  return null;
}
