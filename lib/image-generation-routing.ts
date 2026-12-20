import {
  GRSAI_PRIMARY_IMAGE_MODEL,
  KIE_NANO_BANANA_EDIT_MODEL,
} from "@/lib/image-provider-adapters";
import { RUNWARE_Z_IMAGE_MODEL } from "@/lib/image-providers/runware-z-image";
import { SIRAY_Z_IMAGE_T2I_MODEL } from "@/lib/image-providers/siray-z-image";

export type RoutedImageProvider =
  | "cloudflare"
  | "replicate"
  | "grsai"
  | "evolink"
  | "siray"
  | "runware"
  | "fal"
  | "kie";

export const CLOUDFLARE_FLUX_SCHNELL_MODEL =
  "@cf/black-forest-labs/flux-1-schnell";
export const REPLICATE_SDXL_LIGHTNING_MODEL = "bytedance/sdxl-lightning-4step";
export const REPLICATE_FLUX_KLEIN_MODEL = "black-forest-labs/flux-2-klein-4b";
export const EVOLINK_Z_IMAGE_MODEL = "z-image-turbo";

export type ImageRouteKey =
  | "free_t2i_standard"
  | "free_t2i_complex"
  // Historical records created before model selection was removed from routing.
  | "free_t2i_enhanced"
  | "paid_t2i"
  | "free_edit"
  | "paid_edit";

export type ImageRoutePlan = {
  key: ImageRouteKey;
  primary: { provider: RoutedImageProvider; model: string };
  fallback?: { provider: RoutedImageProvider; model: string };
  finalFallback?: { provider: RoutedImageProvider; model: string };
  ultimateFallback?: { provider: RoutedImageProvider; model: string };
};

// Keep provider strategy in one place so changing an ordered provider chain does
// not touch provider clients, task lifecycle, billing, polling, or webhooks.
// Primary T2I uses healthy funded GRSAI (gpt-image-2.5) with EvoLink / Replicate
// fallbacks; photo editing (free_edit / paid_edit) uses fast KIE nano-banana-edit
// primary (~10-18s) with GRSAI gpt-image-2.5 fallback so mobile edit users never
// stall 60s+ waiting for a first result.
export const IMAGE_ROUTE_POLICY = {
  free_t2i: {
    primary: { provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL },
    fallback: { provider: "evolink", model: EVOLINK_Z_IMAGE_MODEL },
    finalFallback: {
      provider: "replicate",
      model: REPLICATE_FLUX_KLEIN_MODEL,
    },
    ultimateFallback: {
      provider: "replicate",
      model: REPLICATE_SDXL_LIGHTNING_MODEL,
    },
  },
  paid_t2i: {
    primary: { provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL },
    fallback: { provider: "evolink", model: EVOLINK_Z_IMAGE_MODEL },
    finalFallback: {
      provider: "replicate",
      model: REPLICATE_FLUX_KLEIN_MODEL,
    },
  },
  free_edit: {
    primary: { provider: "kie", model: KIE_NANO_BANANA_EDIT_MODEL },
    fallback: { provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL },
  },
  paid_edit: {
    primary: { provider: "kie", model: KIE_NANO_BANANA_EDIT_MODEL },
    fallback: { provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL },
  },
} satisfies Record<
  "free_t2i" | "paid_t2i" | "free_edit" | "paid_edit",
  Pick<
    ImageRoutePlan,
    "primary" | "fallback" | "finalFallback" | "ultimateFallback"
  >
>;

export function shouldUseComplexFreeTextModel(input: { prompt: string }) {
  const prompt = input.prompt.trim();
  const nonEmptyLines = prompt
    .split(/\r?\n/)
    .filter((line) => line.trim()).length;
  return prompt.length >= 320 || nonEmptyLines >= 4;
}

export function selectImageRoute(input: {
  paidUser: boolean;
  mode: "t2i" | "edit";
  prompt: string;
}): ImageRoutePlan {
  if (input.paidUser && input.mode === "edit") {
    return {
      key: "paid_edit",
      ...IMAGE_ROUTE_POLICY.paid_edit,
    };
  }

  if (input.paidUser) {
    return {
      key: "paid_t2i",
      ...IMAGE_ROUTE_POLICY.paid_t2i,
    };
  }

  if (input.mode === "edit") {
    return {
      key: "free_edit",
      ...IMAGE_ROUTE_POLICY.free_edit,
    };
  }

  const complex = shouldUseComplexFreeTextModel({ prompt: input.prompt });
  return {
    key: complex ? "free_t2i_complex" : "free_t2i_standard",
    ...IMAGE_ROUTE_POLICY.free_t2i,
  };
}

export function routePlanFromRequestParams(params: {
  routeKey?: ImageRouteKey;
  primaryProvider?: RoutedImageProvider;
  primaryModel?: string;
  fallbackProvider?: RoutedImageProvider;
  fallbackModel?: string;
  finalFallbackProvider?: RoutedImageProvider;
  finalFallbackModel?: string;
  ultimateFallbackProvider?: RoutedImageProvider;
  ultimateFallbackModel?: string;
}): ImageRoutePlan | undefined {
  if (!params.routeKey || !params.primaryProvider || !params.primaryModel) {
    return undefined;
  }
  return {
    key: params.routeKey,
    primary: { provider: params.primaryProvider, model: params.primaryModel },
    ...(params.fallbackProvider && params.fallbackModel
      ? {
          fallback: {
            provider: params.fallbackProvider,
            model: params.fallbackModel,
          },
        }
      : {}),
    ...(params.finalFallbackProvider && params.finalFallbackModel
      ? {
          finalFallback: {
            provider: params.finalFallbackProvider,
            model: params.finalFallbackModel,
          },
        }
      : {}),
    ...(params.ultimateFallbackProvider && params.ultimateFallbackModel
      ? {
          ultimateFallback: {
            provider: params.ultimateFallbackProvider,
            model: params.ultimateFallbackModel,
          },
        }
      : {}),
  };
}
