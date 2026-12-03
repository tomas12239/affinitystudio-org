import type { ImageGeneration } from '@/types/image-generation';
import { downloadValidateAndStoreGeneratedImage } from '@/lib/image-generation-assets';
import { downloadUpscaylOutput } from '@/lib/upscayl-output-download';
import { newStorage } from '@/lib/storage';

export async function storeImageHubOutput(record: ImageGeneration, url: string) {
 const source = new URL(url);
 if (source.protocol !== 'https:' || source.username || source.password || source.port) throw Error('invalid_hub_media');
 const replicate = source.hostname === 'replicate.delivery' || source.hostname.endsWith('.replicate.delivery');
 const headers: Record<string,string> = replicate && process.env.REPLICATE_API_TOKEN
   ? {Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}`} : {};
 if (record.request_params?.tool === 'upscayl') {
  const {bytes,contentType} = await downloadUpscaylOutput(url,headers,(input,init)=>fetch(input,{...init,redirect:'manual'}));
  return newStorage().uploadFile({body:bytes,contentType,key:`generated-images/${record.user_uuid}/hub-${record.uuid}.${contentType.split('/')[1]}`});
 }
 return downloadValidateAndStoreGeneratedImage({sourceUrl:url,userUuid:record.user_uuid,generationUuid:record.uuid,provider:'gatehub',headers});
}
