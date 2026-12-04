/* global ort */

importScripts("/models/background-remover/runtime/ort.wasm.min.js");

const MODEL_SIZE = 320;
const MODELS = {
  full: {
    url: "https://huggingface.co/f5aiteam/rembg/resolve/0097d75761f9310c2041e7c64bb30846071ccb06/u2net.onnx?download=true",
    byteLength: 175_997_641,
  },
  lite: {
    url: "/models/background-remover/u2netp.onnx",
    byteLength: 4_574_861,
  },
};
const FULL_MODEL_MAX_DOWNLOAD_MS = 30_000;
const FULL_MODEL_ESTIMATE_AFTER_MS = 3_000;
const MODEL_CACHE_DB = "affinitystudio-browser-models";
const MODEL_CACHE_STORE = "models";
const MODEL_CACHE_VERSION = 1;
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD = [0.229, 0.224, 0.225];

let sessionPromise;
let activeSession;
let activeModelTier;

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = "/models/background-remover/runtime/";

const getErrorMessage = (error) =>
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

const readCachedModel = async (model) => {
  const database = await openModelCache();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(MODEL_CACHE_STORE, "readonly");
      const request = transaction.objectStore(MODEL_CACHE_STORE).get(model.url);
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

const cacheModel = async (model, buffer) => {
  const database = await openModelCache();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(MODEL_CACHE_STORE, "readwrite");
      transaction.objectStore(MODEL_CACHE_STORE).put(buffer, model.url);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
};

const fetchModel = async (tier, model) => {
  const controller = new AbortController();
  let downloadTooSlow = false;
  let timeoutId;
  if (tier === "full") {
    timeoutId = setTimeout(() => {
      downloadTooSlow = true;
      controller.abort();
    }, FULL_MODEL_MAX_DOWNLOAD_MS);
  }

  try {
    let response;
    try {
      response = await fetch(model.url, {
        cache: "force-cache",
        signal: controller.signal,
      });
    } catch (error) {
      if (downloadTooSlow) {
        throw new Error("Full background-removal model download was too slow");
      }
      throw error;
    }
    if (!response.ok) {
      throw new Error(`Unable to load background-removal model (${response.status})`);
    }

    if (!response.body) {
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength !== model.byteLength) {
        throw new Error("Background-removal model failed integrity validation");
      }
      return buffer;
    }

    const output = new Uint8Array(model.byteLength);
    const reader = response.body.getReader();
    const startedAt = performance.now();
    let received = 0;

    while (true) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (downloadTooSlow) {
          throw new Error("Full background-removal model download was too slow");
        }
        throw error;
      }
      if (chunk.done) break;
      if (received + chunk.value.byteLength > output.byteLength) {
        throw new Error("Background-removal model exceeded its expected size");
      }
      output.set(chunk.value, received);
      received += chunk.value.byteLength;

      if (tier === "full") {
        const elapsedMs = performance.now() - startedAt;
        if (elapsedMs >= FULL_MODEL_ESTIMATE_AFTER_MS && received > 0) {
          const projectedMs = (elapsedMs * model.byteLength) / received;
          if (projectedMs > FULL_MODEL_MAX_DOWNLOAD_MS) {
            downloadTooSlow = true;
            controller.abort();
            throw new Error("Full background-removal model download was too slow");
          }
        }
      }
    }

    if (received !== model.byteLength) {
      throw new Error("Background-removal model failed integrity validation");
    }
    return output.buffer;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

const loadModel = async (tier) => {
  const model = MODELS[tier];
  try {
    const cached = await readCachedModel(model);
    if (cached?.byteLength === model.byteLength) {
      console.info("[BrowserBackgroundRemoverWorker] model cache hit", {
        tier,
        bytes: cached.byteLength,
      });
      return cached;
    }
  } catch {
    // Some private-browsing modes disable IndexedDB; HTTP cache still works.
  }

  const downloadStartedAt = performance.now();
  console.info("[BrowserBackgroundRemoverWorker] model download started", {
    tier,
    expectedBytes: model.byteLength,
  });
  const buffer = await fetchModel(tier, model);
  console.info("[BrowserBackgroundRemoverWorker] model download completed", {
    tier,
    bytes: buffer.byteLength,
    durationMs: Math.round(performance.now() - downloadStartedAt),
  });
  try {
    await cacheModel(model, buffer);
    console.info("[BrowserBackgroundRemoverWorker] model cached", { tier });
  } catch {
    // A cache write failure must not fail the current image.
  }
  return buffer;
};

const createSession = async (tier) => {
  const model = await loadModel(tier);
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  activeSession = session;
  activeModelTier = tier;
  return session;
};

const getSession = (preferredModel) => {
  if (!sessionPromise) {
    const sessionStartedAt = performance.now();
    sessionPromise = createSession(preferredModel)
      .catch(async (error) => {
        if (preferredModel !== "full") throw error;
        console.warn(
          "[BrowserBackgroundRemoverWorker] full model unavailable; falling back to lite",
          { error: getErrorMessage(error) },
        );
        return createSession("lite");
      })
      .then((session) => {
        console.info("[BrowserBackgroundRemoverWorker] session ready", {
          tier: activeModelTier,
          durationMs: Math.round(performance.now() - sessionStartedAt),
        });
        return session;
      });
  }
  return sessionPromise;
};

const disposeSession = async () => {
  const session = activeSession;
  activeSession = undefined;
  activeModelTier = undefined;
  sessionPromise = undefined;
  try {
    await session?.release?.();
  } catch {
    // Session cleanup is best-effort after an inference failure.
  }
};

const releaseCanvas = (canvas) => {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
};

const isOutOfMemoryError = (error) => {
  const message = getErrorMessage(error);
  return (
    error instanceof RangeError ||
    /out of memory|insufficient memory|memory access out of bounds|allocation failed|array buffer allocation/i.test(
      message,
    )
  );
};

const buildInputTensor = (pixels) => {
  const pixelCount = MODEL_SIZE * MODEL_SIZE;
  const input = new Float32Array(3 * pixelCount);
  let maxValue = 0;

  for (let index = 0; index < pixels.length; index += 4) {
    maxValue = Math.max(maxValue, pixels[index], pixels[index + 1], pixels[index + 2]);
  }
  const scaledMaximum = Math.max(maxValue / 255, Number.EPSILON);

  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const rgbaOffset = pixel * 4;
    for (let channel = 0; channel < 3; channel += 1) {
      const scaled = pixels[rgbaOffset + channel] / 255 / scaledMaximum;
      input[channel * pixelCount + pixel] =
        (scaled - IMAGENET_MEAN[channel]) / IMAGENET_STD[channel];
    }
  }

  return new ort.Tensor("float32", input, [1, 3, MODEL_SIZE, MODEL_SIZE]);
};

const createMaskCanvas = (values) => {
  let minimum = Number.POSITIVE_INFINITY;
  let maximum = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < values.length; index += 1) {
    minimum = Math.min(minimum, values[index]);
    maximum = Math.max(maximum, values[index]);
  }
  const range = Math.max(maximum - minimum, Number.EPSILON);
  const maskPixels = new Uint8ClampedArray(MODEL_SIZE * MODEL_SIZE * 4);
  for (let pixel = 0; pixel < MODEL_SIZE * MODEL_SIZE; pixel += 1) {
    const alpha = Math.round(((values[pixel] - minimum) / range) * 255);
    const offset = pixel * 4;
    maskPixels[offset] = 255;
    maskPixels[offset + 1] = 255;
    maskPixels[offset + 2] = 255;
    maskPixels[offset + 3] = alpha;
  }

  const canvas = new OffscreenCanvas(MODEL_SIZE, MODEL_SIZE);
  const context = canvas.getContext("2d", { alpha: true });
  if (!context) throw new Error("Unable to create mask canvas");
  context.putImageData(new ImageData(maskPixels, MODEL_SIZE, MODEL_SIZE), 0, 0);
  return canvas;
};

const removeBackground = async (source, preferredModel) => {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
    throw new Error("This browser does not support local image processing");
  }

  const inferenceStartedAt = performance.now();
  let bitmap;
  let inputCanvas;
  let maskCanvas;
  let outputCanvas;
  let inputTensor;
  let outputTensor;
  try {
    bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
    if (bitmap.width < 1 || bitmap.height < 1) {
      throw new Error("Source image has invalid dimensions");
    }

    inputCanvas = new OffscreenCanvas(MODEL_SIZE, MODEL_SIZE);
    const inputContext = inputCanvas.getContext("2d", {
      alpha: false,
      willReadFrequently: true,
    });
    if (!inputContext) throw new Error("Unable to create input canvas");
    inputContext.drawImage(bitmap, 0, 0, MODEL_SIZE, MODEL_SIZE);
    const pixels = inputContext.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data;

    const session = await getSession(preferredModel);
    const inputName = session.inputNames[0];
    const outputName = session.outputNames[0];
    if (!inputName || !outputName) throw new Error("Model tensor names are missing");
    inputTensor = buildInputTensor(pixels);
    const outputs = await session.run({ [inputName]: inputTensor });
    outputTensor = outputs[outputName];
    const mask = outputTensor?.data;
    if (!(mask instanceof Float32Array) || mask.length < MODEL_SIZE * MODEL_SIZE) {
      throw new Error("Model returned an invalid mask");
    }

    outputCanvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const outputContext = outputCanvas.getContext("2d", { alpha: true });
    if (!outputContext) throw new Error("Unable to create output canvas");
    outputContext.drawImage(bitmap, 0, 0);
    outputContext.globalCompositeOperation = "destination-in";
    outputContext.imageSmoothingEnabled = true;
    outputContext.imageSmoothingQuality = "high";
    maskCanvas = createMaskCanvas(mask);
    outputContext.drawImage(maskCanvas, 0, 0, bitmap.width, bitmap.height);
    outputContext.globalCompositeOperation = "source-over";
    const output = await outputCanvas.convertToBlob({ type: "image/png" });
    console.info("[BrowserBackgroundRemoverWorker] inference completed", {
      width: bitmap.width,
      height: bitmap.height,
      inputBytes: source.size,
      outputBytes: output.size,
      durationMs: Math.round(performance.now() - inferenceStartedAt),
      modelTier: activeModelTier,
    });
    return output;
  } catch (error) {
    if (isOutOfMemoryError(error)) {
      console.error("[BrowserBackgroundRemoverWorker] browser out of memory", {
        sourceBytes: source.size,
        modelTier: activeModelTier || preferredModel,
      });
      throw new Error("Browser ran out of memory while removing the background");
    }
    throw error;
  } finally {
    inputTensor?.dispose?.();
    outputTensor?.dispose?.();
    bitmap?.close?.();
    releaseCanvas(inputCanvas);
    releaseCanvas(maskCanvas);
    releaseCanvas(outputCanvas);
  }
};

self.onmessage = async (event) => {
  const { id, source, preferredModel = "lite", reason = "unspecified" } = event.data;
  try {
    const runtimeWarm = Boolean(sessionPromise);
    console.info("[BrowserBackgroundRemoverWorker] processing request", {
      preferredModel,
      selectionReason: reason,
    });
    const blob = await removeBackground(source, preferredModel);
    self.postMessage({ id, ok: true, blob, modelTier: activeModelTier || preferredModel, runtimeWarm });
  } catch (error) {
    await disposeSession();
    self.postMessage({ id, ok: false, error: getErrorMessage(error) });
  }
};
