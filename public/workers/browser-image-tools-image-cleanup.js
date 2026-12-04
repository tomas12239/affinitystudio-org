/* global ort */

importScripts("/models/background-remover/runtime/ort.wasm.min.js");

const MODEL_URL =
  "https://pub-1e73368cc19442939402bbabeabf389b.r2.dev/browser-models/image-cleanup/migan_pipeline_v2.onnx";
const MODEL_BYTE_LENGTH = 28_079_181;
const MODEL_CACHE_DB = "affinitystudio-browser-models";
const MODEL_CACHE_STORE = "models";
const MODEL_CACHE_VERSION = 1;

let sessionPromise;

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = "/models/background-remover/runtime/";

const errorMessage = (error) =>
  error instanceof Error ? error.message : String(error);

const openModelCache = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(MODEL_CACHE_DB, MODEL_CACHE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(MODEL_CACHE_STORE)) {
        database.createObjectStore(MODEL_CACHE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const readCachedModel = async () => {
  const database = await openModelCache();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(MODEL_CACHE_STORE, "readonly");
      const request = transaction.objectStore(MODEL_CACHE_STORE).get(MODEL_URL);
      request.onsuccess = () => {
        const value = request.result;
        resolve(value instanceof ArrayBuffer ? value : undefined);
      };
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
};

const cacheModel = async (buffer) => {
  const database = await openModelCache();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(MODEL_CACHE_STORE, "readwrite");
      transaction.objectStore(MODEL_CACHE_STORE).put(buffer, MODEL_URL);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
};

const fetchModel = async () => {
  const response = await fetch(MODEL_URL, {
    mode: "cors",
    credentials: "omit",
    cache: "force-cache",
  });
  if (!response.ok) {
    throw new Error(`Unable to load image-cleanup model (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== MODEL_BYTE_LENGTH) {
    throw new Error("Image-cleanup model failed integrity validation");
  }
  return buffer;
};

const loadModel = async () => {
  try {
    const cached = await readCachedModel();
    if (cached?.byteLength === MODEL_BYTE_LENGTH) {
      console.info("[BrowserImageCleanupWorker] model cache hit", {
        bytes: cached.byteLength,
      });
      return cached;
    }
  } catch {
    // Private browsing may disable IndexedDB. The HTTP cache is still useful.
  }

  const startedAt = performance.now();
  console.info("[BrowserImageCleanupWorker] model download started");
  const model = await fetchModel();
  console.info("[BrowserImageCleanupWorker] model download completed", {
    bytes: model.byteLength,
    durationMs: Math.round(performance.now() - startedAt),
  });
  try {
    await cacheModel(model.slice(0));
    console.info("[BrowserImageCleanupWorker] model cached");
  } catch {
    // Cache failure must not fail this image.
  }
  return model;
};

const getSession = () => {
  if (!sessionPromise) {
    const startedAt = performance.now();
    sessionPromise = loadModel().then(async (model) => {
      const session = await ort.InferenceSession.create(model, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
      console.info("[BrowserImageCleanupWorker] session ready", {
        durationMs: Math.round(performance.now() - startedAt),
      });
      return session;
    });
  }
  return sessionPromise;
};

const imageToRgbTensor = (imageData) => {
  const pixelCount = imageData.width * imageData.height;
  const rgb = new Uint8Array(pixelCount * 3);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    rgb[pixel] = imageData.data[offset];
    rgb[pixelCount + pixel] = imageData.data[offset + 1];
    rgb[pixelCount * 2 + pixel] = imageData.data[offset + 2];
  }
  return new ort.Tensor(
    "uint8",
    rgb,
    [1, 3, imageData.height, imageData.width],
  );
};

// MI-GAN uses 255 for pixels to preserve and 0 for pixels to repair.
const maskToTensor = (maskData) => {
  const pixelCount = maskData.width * maskData.height;
  const mask = new Uint8Array(pixelCount);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    mask[pixel] = maskData.data[pixel * 4] < 128 ? 255 : 0;
  }
  return new ort.Tensor(
    "uint8",
    mask,
    [1, 1, maskData.height, maskData.width],
  );
};

const renderOutput = async (output, sourceData, maskData, width, height) => {
  const pixelCount = width * height;
  if (!(output instanceof Uint8Array) || output.length < pixelCount * 3) {
    throw new Error("Image-cleanup model returned invalid output");
  }

  const rgba = new Uint8ClampedArray(pixelCount * 4);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    const painted = maskData.data[offset] > 128;
    rgba[offset] = painted ? output[pixel] : sourceData.data[offset];
    rgba[offset + 1] = painted
      ? output[pixelCount + pixel]
      : sourceData.data[offset + 1];
    rgba[offset + 2] = painted
      ? output[pixelCount * 2 + pixel]
      : sourceData.data[offset + 2];
    rgba[offset + 3] = sourceData.data[offset + 3];
  }

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { alpha: true });
  if (!context) throw new Error("Unable to create output canvas");
  context.putImageData(new ImageData(rgba, width, height), 0, 0);
  return canvas.convertToBlob({ type: "image/png" });
};

const decodeToImageData = async (blob, width, height) => {
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const canvas = new OffscreenCanvas(width || bitmap.width, height || bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Unable to create input canvas");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
};

const cleanUpImage = async (source, mask, operation) => {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
    throw new Error("This browser does not support local image processing");
  }

  const startedAt = performance.now();
  const sourceData = await decodeToImageData(source);
  if (sourceData.width < 1 || sourceData.height < 1) {
    throw new Error("Source image has invalid dimensions");
  }
  const maskData = await decodeToImageData(mask, sourceData.width, sourceData.height);
  const session = await getSession();
  const feeds = {
    image: imageToRgbTensor(sourceData),
    mask: maskToTensor(maskData),
  };
  const output = (await session.run(feeds)).result?.data;
  const blob = await renderOutput(
    output,
    sourceData,
    maskData,
    sourceData.width,
    sourceData.height,
  );
  console.info("[BrowserImageCleanupWorker] inference completed", {
    operation,
    width: sourceData.width,
    height: sourceData.height,
    inputBytes: source.size,
    outputBytes: blob.size,
    durationMs: Math.round(performance.now() - startedAt),
  });
  return blob;
};

self.onmessage = async (event) => {
  const { id, source, mask, operation } = event.data;
  try {
    const runtimeWarm = Boolean(sessionPromise);
    const blob = await cleanUpImage(source, mask, operation);
    self.postMessage({ id, ok: true, blob, modelTier: "migan_pipeline_v2", runtimeWarm });
  } catch (error) {
    sessionPromise = undefined;
    self.postMessage({ id, ok: false, error: errorMessage(error) });
  }
};
