import { createHash } from 'node:crypto';
import type { ImageGenerationRequestParams } from '@/types/image-generation';
import { imageHubModel } from './image-hub-policy';
import { isImageHubUser } from './image-hub-params';
import { createImageGenerationParent, generationIdFromClientRequest } from './image-generation-submission';
import { findImageGenerationByUuid } from '@/models/image-generation';
import { syncImageHub } from './image-hub';

// Admission stays behind each original endpoint's auth, validation and moderation.
export async function tryDirectImageHub(input: {
  userUuid: string; clientRequestId?: unknown; provider: 'kie' | 'grsai';
  params: ImageGenerationRequestParams; elements?: string; batchId?: string; batchIndex?: number;
}) {
  const id = generationIdFromClientRequest(input.clientRequestId);
  const existing = await findImageGenerationByUuid(id);
  const fingerprint = createHash('sha256').update(JSON.stringify([
    input.provider, input.params.mode, input.params.generationPrompt || input.params.prompt,
    input.params.aspectRatio, input.params.imageSize, input.params.publicImageUrls,
    input.batchId || null, input.batchIndex || null,
  ])).digest('hex');
  if (existing?.request_params?.hubModel) {
    if (existing.user_uuid !== input.userUuid || existing.request_params.requestFingerprint !== fingerprint)
      throw Error('generation_request_conflict');
    return syncImageHub(existing);
  }
  if (!await isImageHubUser(input.userUuid)) return;
  if (existing) throw Error('generation_request_conflict');
  const model = input.provider === 'kie' ? input.params.kieFallbackModel : input.params.grsaiModel;
  const parent = await createImageGenerationParent({generationId: id, userUuid: input.userUuid,
    route: {key: `direct-${input.provider}`, primary: {provider: input.provider, model}},
    params: {...input.params, runtime: 'direct-image-v1', hubEntry: input.provider, hubModel: imageHubModel({...input.params, runtime: "direct-image-v1", hubEntry: input.provider}), requestFingerprint: fingerprint},
    elements: input.elements, batchId: input.batchId, batchIndex: input.batchIndex });
  if (parent.record.request_params?.requestFingerprint !== fingerprint) throw Error('generation_request_conflict');
  return syncImageHub(parent.record);
}
