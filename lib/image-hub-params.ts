import type { ImageGenerationRequestParams } from '@/types/image-generation';
import { imageHubModel, imageHubCanary } from './image-hub-policy';
export async function isImageHubUser(userUuid: string) {
  if (process.env.IMAGE_HUB_ENABLED !== 'true' || !process.env.IMAGE_HUB_API_KEY) return false;
  const { findUserByUuid } = await import('@/models/user');
  const user = await findUserByUuid(userUuid);
  return Boolean(user?.email && imageHubCanary(user.email, process.env));
}
export async function prepareImageHubParams(p: ImageGenerationRequestParams, userUuid: string) {
  const hubModel = imageHubModel(p);
  return hubModel && await isImageHubUser(userUuid) ? {...p, hubModel, ...(p.tool ? {hubAdmissionReady: false} : {})} : p;
}
