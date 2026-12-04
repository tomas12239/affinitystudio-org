import { JSONValue, experimental_generateImage as generateImage } from "ai";
import { respData, respErr } from "@/lib/resp";
import { generationCountryFromHeaders, requiresRegionalImageModeration, moderateGenerationPrompt, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";


import type { ImageModelV1 } from "@ai-sdk/provider";
import { getUuid } from "@/lib/hash";
import { kling } from "@/aisdk/kling";
import { newStorage, base64ToArrayBuffer } from "@/lib/storage";
import { openai } from "@ai-sdk/openai";
import Replicate from "replicate";

const replicate = new Replicate({
  auth: process.env.REPLICATE_API_TOKEN,
});

export async function POST(req: Request) {
  try {
    if (requiresRegionalImageModeration(generationCountryFromHeaders(req.headers), videoBrowserSignalsFromHeaders(req.headers))) return respErr("reviewed_generation_endpoint_required");
    const { prompt, provider, model } = await req.json();
    if (!prompt || !provider || !model) {
      return respErr("invalid params");
    }
    if (
      typeof prompt !== "string" ||
      !moderateGenerationPrompt(prompt, "image", generationCountryFromHeaders(req.headers),
        videoBrowserSignalsFromHeaders(req.headers)).allowed
    ) {
      return respErr("prompt_nsfw_not_supported");
    }

    let imageModel: ImageModelV1;
    let providerOptions: Record<string, Record<string, JSONValue>> = {};

    switch (provider) {
      case "openai":
        imageModel = openai.image(model);
        providerOptions = {
          openai: {
            quality: "hd",
            style: "natural",
          },
        };
        break;
      case "replicate":
        // 使用新的replicate包
        try {
          const input = {
            prompt: prompt,
            output_format: "png"
          };
          
          const output = await replicate.run(model, { input });
          
          // 处理输出
          if (output && typeof output === 'string') {
            // 如果输出是URL，下载图片并处理
            const response = await fetch(output);
            const imageBuffer = await response.arrayBuffer();
            
            const storage = newStorage();
            const batch = getUuid();
            const filename = `replicate_image_${batch}_0.png`;
            const key = `affinitystudio/${filename}`;
            
            try {
              const res = await storage.uploadFile({
                body: imageBuffer,
                key,
                contentType: "image/png",
                disposition: "inline",
              });
              
              return respData([{
                ...res,
                provider,
                filename,
              }]);
            } catch (err) {
              console.log("upload file failed:", err);
              return respData([{
                provider,
                filename,
              }]);
            }
          } else {
            return respErr("replicate output format not supported");
          }
        } catch (err) {
          console.log("replicate generation failed:", err);
          return respErr("replicate generation failed");
        }
        break;
      case "kling":
        imageModel = kling.image(model);
        providerOptions = {
          kling: {},
        };
        break;
      default:
        return respErr("invalid provider");
    }

    // 对于非replicate提供商，使用原有的逻辑
    if (provider !== "replicate") {
      const { images, warnings } = await generateImage({
        model: imageModel,
        prompt: prompt,
        n: 1,
        providerOptions,
      });

      if (warnings.length > 0) {
        console.log("gen images warnings:", provider, warnings);
        return respErr("gen images failed");
      }

      const storage = newStorage();
      const batch = getUuid();

      const processedImages = await Promise.all(
        images.map(async (image, index) => {
          const filename = `${provider}_image_${batch}_${index}.png`;
          const key = `affinitystudio/${filename}`;
          const body = base64ToArrayBuffer(image.base64);

          try {
            const res = await storage.uploadFile({
              body,
              key,
              contentType: "image/png",
              disposition: "inline",
            });

            return {
              ...res,
              provider,
              filename,
            };
          } catch (err) {
            console.log("upload file failed:", err);
            return {
              provider,
              filename,
            };
          }
        })
      );

      return respData(processedImages);
    }
  } catch (err) {
    console.log("gen image failed:", err);
    return respErr("gen image failed");
  }
}
