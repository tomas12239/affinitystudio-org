import {headers,cookies} from 'next/headers';
import {mergeCheckoutLanguage,normalizeCheckoutLanguageContext} from './checkout-language';

export async function attachOrderLanguage<T extends object>(values:T,force=false):Promise<T>{
  if(!force&&!Object.prototype.hasOwnProperty.call(values,'order_detail'))return values;
  try{
    const h=await headers();const c=await cookies();
    const context=normalizeCheckoutLanguageContext(c.get('checkout_language')?.value,h.get('accept-language'),h.get('cf-ipcountry')?.toUpperCase()||null);
    const detail=(values as {order_detail?:string}).order_detail;
    return {...values,order_detail:mergeCheckoutLanguage(detail,context)};
  }catch{return values;}
}
