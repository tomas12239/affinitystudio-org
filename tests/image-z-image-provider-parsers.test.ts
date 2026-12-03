import assert from "node:assert/strict";
import test from "node:test";

// @ts-ignore Node's --experimental-strip-types runner requires the explicit extension.
import {
  parseRunwareImageResponse,
  runwareTaskId,
} from "../lib/image-providers/runware-z-image.ts";
// @ts-ignore Node's --experimental-strip-types runner requires the explicit extension.
import {
  parseFalImageResult,
  parseFalImageWebhook,
} from "../lib/image-providers/fal-z-image.ts";
// @ts-ignore Node's --experimental-strip-types runner requires the explicit extension.
import {
  createSirayZImageTask,
  parseSirayTaskStatus,
  querySirayZImageTask,
  sirayTaskId,
} from "../lib/image-providers/siray-z-image.ts";

test("Runware parser covers processing, success, and provider failure", () => {
  assert.deepEqual(
    parseRunwareImageResponse({
      data: [{ taskUUID: "runware-task", status: "processing", progress: 42 }],
    }),
    { status: "processing", rawState: "processing", progress: 42 },
  );
  assert.deepEqual(
    parseRunwareImageResponse({
      data: [
        {
          taskUUID: "runware-task",
          status: "success",
          imageURL: "https://example.com/result.png",
        },
      ],
    }),
    {
      status: "succeeded",
      rawState: "success",
      resultUrl: "https://example.com/result.png",
    },
  );
  const failed = parseRunwareImageResponse({
    errors: [
      {
        taskUUID: "runware-task",
        status: "error",
        code: "timeoutProvider",
        message: "temporary provider timeout",
      },
    ],
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.status === "failed" && failed.code, "timeoutProvider");
  assert.equal(runwareTaskId({ data: [{ taskUUID: "runware-task" }] }), "runware-task");
});

test("fal parser covers result and webhook success/failure", () => {
  assert.deepEqual(
    parseFalImageResult({
      images: [{ url: "https://example.com/fal-result.png" }],
    }),
    {
      status: "succeeded",
      rawState: "COMPLETED",
      resultUrl: "https://example.com/fal-result.png",
    },
  );
  assert.equal(
    parseFalImageWebhook({
      request_id: "fal-request",
      status: "OK",
      payload: { images: [{ url: "https://example.com/fal-result.png" }] },
    }).status,
    "succeeded",
  );
  const failed = parseFalImageWebhook({
    request_id: "fal-request",
    status: "ERROR",
    error: "capacity exhausted",
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.status === "failed" && failed.code, "fal_generation_failed");
});

test("Siray adapter uses its text-to-image submit and polling contracts", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.SIRAY_API_KEY;
  const requests: Array<{ url: string; method: string; body?: unknown }> = [];
  process.env.SIRAY_API_KEY = "test-key";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method || "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (init?.method === "POST") {
      return new Response(
        JSON.stringify({ code: "success", data: { task_id: "image_siray_1" }, message: "ok" }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        code: "success",
        data: {
          task_id: "image_siray_1",
          status: "SUCCESS",
          progress: "100%",
          outputs: ["https://example.com/siray.png"],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  try {
    const params = {
      prompt: "A tea cup on a table",
      mode: "t2i" as const,
      aspectRatio: "16:9",
      imageSize: "1K",
      publicImageUrls: [],
      requestedModel: "nano-banana",
      grsaiModel: "nano-banana-fast",
      kieFallbackModel: "google/nano-banana-edit",
    };
    assert.deepEqual(await createSirayZImageTask({ params }), {
      outcome: "accepted",
      externalTaskId: "image_siray_1",
    });
    assert.deepEqual(requests[0], {
      url: "https://api.siray.ai/v1/images/generations/async",
      method: "POST",
      body: {
        model: "alibaba/z-image-turbo-t2i",
        prompt: "A tea cup on a table",
        size: "1024x768",
      },
    });
    assert.deepEqual(await querySirayZImageTask("image_siray_1"), {
      status: "succeeded",
      rawState: "SUCCESS",
      resultUrl: "https://example.com/siray.png",
    });
    assert.equal(
      requests[1]?.url,
      "https://api.siray.ai/v1/images/generations/async/image_siray_1",
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SIRAY_API_KEY;
    else process.env.SIRAY_API_KEY = originalKey;
  }
});

test("Siray parser covers processing and provider failure", () => {
  assert.deepEqual(
    parseSirayTaskStatus({
      code: "success",
      data: { status: "IN_PROGRESS", progress: "42%" },
    }),
    { status: "processing", rawState: "IN_PROGRESS", progress: 42 },
  );
  const failed = parseSirayTaskStatus({
    code: "success",
    data: { status: "FAILURE", fail_reason: "capacity exhausted" },
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.status === "failed" && failed.code, "siray_generation_failed");
});

test("Siray create accepts task ids across production gateway response variants", async () => {
  assert.equal(
    sirayTaskId({ code: 200, message: "Success", data: { task_id: "snake-id" } }),
    "snake-id",
  );
  assert.equal(
    sirayTaskId({ code: 0, message: "Success", data: { taskId: "camel-id" } }),
    "camel-id",
  );
  assert.equal(
    sirayTaskId({ code: "success", message: "Success", data: { id: "data-id" } }),
    "data-id",
  );
  assert.equal(
    sirayTaskId({ code: "success", message: "Success", task_id: "top-level-id" }),
    "top-level-id",
  );
  assert.equal(
    sirayTaskId({ code: "success", message: "Success", data: "string-id" }),
    "string-id",
  );

  const originalFetch = globalThis.fetch;
  const originalKey = process.env.SIRAY_API_KEY;
  process.env.SIRAY_API_KEY = "test-key";
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ code: 200, message: "Success", data: { task_id: "numeric-code-id" } }),
      { status: 200 },
    )) as typeof fetch;

  try {
    const result = await createSirayZImageTask({
      params: {
        prompt: "A tea cup on a table",
        mode: "t2i",
        aspectRatio: "1:1",
        imageSize: "1K",
        publicImageUrls: [],
        requestedModel: "nano-banana",
        grsaiModel: "nano-banana-fast",
        kieFallbackModel: "google/nano-banana-edit",
      },
    });
    assert.deepEqual(result, {
      outcome: "accepted",
      externalTaskId: "numeric-code-id",
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SIRAY_API_KEY;
    else process.env.SIRAY_API_KEY = originalKey;
  }
});
