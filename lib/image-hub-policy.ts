import type { ImageGenerationRequestParams } from '@/types/image-generation';

// Only these image entry points have compatible polling/credit/storage lifecycles.
export function imageHubModel(p: ImageGenerationRequestParams): string | undefined {
  if (p.tool === 'background_remover') return 'phototea-background-remover';
  if (p.tool === 'watermark_remover') return 'phototea-watermark-remover';
  if (p.tool === 'upscayl') return 'phototea-upscayl';
  if (p.runtime === 'direct-image-v1' && p.hubEntry && ['t2i', 'edit'].includes(p.mode))
    return `phototea-${p.hubEntry === 'kie' ? 'kie-direct' : 'grsai'}-${p.mode}`;
  if (p.mode !== 't2i' && p.mode !== 'edit') return;
  if (p.runtime === 'selected-image-v1' && ['qwen-image', 'seedream-5-flash'].includes(p.requestedModel))
    return `phototea-${p.requestedModel}-${p.mode}`;
  if (p.runtime !== 'image-router-v1') return;
  const suffix = `${p.paidUser ? 'paid' : 'free'}-${p.mode}`;
  if (p.requestedModel === 'z-image') return `phototea-${suffix}`;
  if (['nano-banana', 'nano-banana-2', 'nano-banana-pro', 'gpt-image-2'].includes(p.requestedModel))
    return `phototea-${p.requestedModel}-${suffix}`;
}

export function imageHubCanary(email: string, env: Record<string, string | undefined>): boolean {
  return env.IMAGE_HUB_ENABLED === 'true' && Boolean(env.IMAGE_HUB_API_KEY) &&
    (env.IMAGE_HUB_TEST_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
      .includes(email.trim().toLowerCase());
}
