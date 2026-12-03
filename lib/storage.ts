interface StorageConfig {
  endpoint: string;
  region: string;
  accessKey: string;
  secretKey: string;
}

const R2_UPLOAD_TIMEOUT_MS = 15_000;
const MAX_UPLOAD_ATTEMPTS = 2;
const RETRY_DELAY_MS = 250;

function isTransientUploadError(error: unknown) {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("429") ||
    /\b5\d\d\b/.test(message) ||
    message.includes("internalerror") ||
    message.includes("fetch failed") ||
    message.includes("network") ||
    message.includes("socket")
  );
}

export function newStorage(config?: StorageConfig) {
  return new Storage(config);
}

export class Storage {
  private endpoint: string;
  private region: string;
  private accessKey: string;
  private secretKey: string;

  constructor(config?: StorageConfig) {
    this.endpoint = config?.endpoint || process.env.STORAGE_ENDPOINT || "";
    this.region = config?.region || process.env.STORAGE_REGION || "auto";
    this.accessKey = config?.accessKey || process.env.STORAGE_ACCESS_KEY || "";
    this.secretKey = config?.secretKey || process.env.STORAGE_SECRET_KEY || "";

    if (!this.endpoint) {
      throw new Error("STORAGE_ENDPOINT is required");
    }
    if (!this.accessKey || !this.secretKey) {
      throw new Error("STORAGE_ACCESS_KEY/STORAGE_SECRET_KEY are required");
    }
  }

  async uploadFile({
    body,
    key,
    contentType,
    bucket,
    onProgress,
    disposition = "inline",
    timeoutMs = R2_UPLOAD_TIMEOUT_MS,
    maxAttempts = MAX_UPLOAD_ATTEMPTS,
  }: {
    body: ArrayBuffer | Uint8Array;
    key: string;
    contentType?: string;
    bucket?: string;
    onProgress?: (progress: number) => void;
    disposition?: "inline" | "attachment";
    timeoutMs?: number;
    maxAttempts?: number;
  }) {
    if (!bucket) {
      bucket = process.env.STORAGE_BUCKET || "";
    }

    if (!bucket) {
      throw new Error("Bucket is required");
    }

    const bodyBuffer = toArrayBuffer(body);
    const endpointUrl = new URL(this.endpoint);
    const uri = encodeURIPath(`/${bucket}/${key}`);
    const queryString = "";

    const headers: Record<string, string> = {
      Host: endpointUrl.hostname,
      "Content-Length": bodyBuffer.byteLength.toString(),
      "Content-Disposition":
        disposition === "attachment"
          ? `attachment; filename="${key.split("/").pop() || "file"}"`
          : "inline",
    };

    if (contentType) {
      headers["Content-Type"] = contentType;
    }

    const signedHeaders = await signRequest(
      "PUT",
      uri,
      queryString,
      headers,
      bodyBuffer,
      this.accessKey,
      this.secretKey,
      this.region
    );

    const url = `${this.endpoint.replace(/\/$/, "")}/${encodeURIPath(
      `${bucket}/${key}`
    )}`;

    let lastError: unknown;
    const safeAttempts = Math.max(1, Math.min(maxAttempts, MAX_UPLOAD_ATTEMPTS));
    const safeTimeoutMs = Math.max(250, Math.min(timeoutMs, R2_UPLOAD_TIMEOUT_MS));
    for (let attempt = 1; attempt <= safeAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        safeTimeoutMs
      );
      try {
        const response = await fetch(url, {
          method: "PUT",
          headers: signedHeaders,
          body: bodyBuffer,
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorText = await safeReadText(response);
          throw new Error(
            `Upload failed: ${response.status} ${response.statusText} - ${errorText}`
          );
        }

        const location = response.headers.get("Location") || url;
        onProgress?.(100);
        return {
          location,
          bucket,
          key,
          filename: key.split("/").pop(),
          url: process.env.STORAGE_DOMAIN
            ? `${process.env.STORAGE_DOMAIN.replace(/\/$/, "")}/${key}`
            : location,
        };
      } catch (error) {
        lastError = error;
        if (
          attempt === safeAttempts ||
          !isTransientUploadError(error)
        ) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      } finally {
        clearTimeout(timeoutId);
      }
    }

    throw lastError || new Error("storage_upload_failed");
  }

  async deleteFile({ key, bucket }: { key: string; bucket?: string }) {
    const resolvedBucket = bucket || process.env.STORAGE_BUCKET || "";
    if (!resolvedBucket) throw new Error("Bucket is required");

    const emptyPayload = new ArrayBuffer(0);
    const endpointUrl = new URL(this.endpoint);
    const uri = encodeURIPath(`/${resolvedBucket}/${key}`);
    const headers = await signRequest(
      "DELETE",
      uri,
      "",
      { Host: endpointUrl.hostname },
      emptyPayload,
      this.accessKey,
      this.secretKey,
      this.region
    );
    const url = `${this.endpoint.replace(/\/$/, "")}/${encodeURIPath(
      `${resolvedBucket}/${key}`
    )}`;
    const response = await fetch(url, {
      method: "DELETE",
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Delete failed: ${response.status} ${response.statusText}`);
    }
    return true;
  }

  async downloadAndUpload({
    url,
    key,
    bucket,
    contentType,
    disposition = "inline",
  }: {
    url: string;
    key: string;
    bucket?: string;
    contentType?: string;
    disposition?: "inline" | "attachment";
  }) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();

    return this.uploadFile({
      body: arrayBuffer,
      key,
      bucket,
      contentType: contentType || response.headers.get("content-type") || undefined,
      disposition,
    });
  }
}

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";

function base64Decode(base64: string): string {
  const atobFn =
    typeof globalThis !== "undefined" &&
    typeof (globalThis as any).atob === "function"
      ? ((globalThis as any).atob as (input: string) => string)
      : undefined;

  if (atobFn) {
    return atobFn(base64);
  }

  let output = "";
  let buffer = 0;
  let bitsCollected = 0;

  for (const char of base64.replace(/=+$/, "")) {
    const value = BASE64_CHARS.indexOf(char);
    if (value === -1) {
      continue;
    }
    buffer = (buffer << 6) | value;
    bitsCollected += 6;
    if (bitsCollected >= 8) {
      bitsCollected -= 8;
      output += String.fromCharCode((buffer >> bitsCollected) & 0xff);
    }
  }

  return output;
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = base64Decode(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);

  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  return bytes.buffer;
}

function toArrayBuffer(data: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (data instanceof ArrayBuffer) {
    return data;
  }

  const sliced = data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength
  );

  if (sliced instanceof SharedArrayBuffer) {
    const buffer = new ArrayBuffer(data.byteLength);
    new Uint8Array(buffer).set(new Uint8Array(sliced));
    return buffer;
  }

  return sliced;
}

async function safeReadText(response: Response) {
  try {
    return await response.text();
  } catch {
    return "<response body unavailable>";
  }
}

function encodeURIPath(path: string): string {
  return path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

const encoder = new TextEncoder();

async function sha256(data: string): Promise<string> {
  const hashBuffer = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(data)
  );
  return bufferToHex(hashBuffer);
}

async function sha256FromArrayBuffer(data: ArrayBuffer): Promise<string> {
  let buffer: ArrayBuffer | Uint8Array;

  if (data instanceof SharedArrayBuffer) {
    const bytes = new Uint8Array(data);
    buffer = new ArrayBuffer(bytes.length);
    new Uint8Array(buffer).set(bytes);
  } else {
    buffer = new Uint8Array(data);
  }

  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer as any);
  return bufferToHex(hashBuffer);
}

function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmacSha256(
  key: string | ArrayBuffer,
  message: string
): Promise<string> {
  const cryptoKey = await importHmacKey(key);
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(message)
  );
  return bufferToHex(signature);
}

async function hmacSha256Raw(
  key: string | ArrayBuffer,
  message: string
): Promise<ArrayBuffer> {
  const cryptoKey = await importHmacKey(key);
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
}

function importHmacKey(key: string | ArrayBuffer) {
  const keyBuffer = typeof key === "string" ? encoder.encode(key) : key;
  return crypto.subtle.importKey(
    "raw",
    keyBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

async function createSignature(
  secretKey: string,
  dateStamp: string,
  regionName: string,
  serviceName: string,
  stringToSign: string
): Promise<string> {
  const kSecret = "AWS4" + secretKey;
  const kDate = await hmacSha256Raw(kSecret, dateStamp);
  const kRegion = await hmacSha256Raw(kDate, regionName);
  const kService = await hmacSha256Raw(kRegion, serviceName);
  const kSigning = await hmacSha256Raw(kService, "aws4_request");
  return hmacSha256(kSigning, stringToSign);
}

function getCanonicalRequest(
  method: string,
  uri: string,
  queryString: string,
  headers: Record<string, string>,
  payloadHash: string
): string {
  const canonicalHeaders = Object.keys(headers)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map((key) => `${key.toLowerCase()}:${headers[key].trim()}\n`)
    .join("");

  const signedHeaders = Object.keys(headers)
    .map((key) => key.toLowerCase())
    .sort()
    .join(";");

  return `${method}\n${uri}\n${queryString}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
}

function getStringToSign(
  timestamp: string,
  credentialScope: string,
  canonicalRequestHash: string
): string {
  return `AWS4-HMAC-SHA256\n${timestamp}\n${credentialScope}\n${canonicalRequestHash}`;
}

async function signRequest(
  method: string,
  uri: string,
  queryString: string,
  headers: Record<string, string>,
  payload: ArrayBuffer,
  accessKey: string,
  secretKey: string,
  region: string,
  service: string = "s3"
): Promise<Record<string, string>> {
  const now = new Date();
  const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");
  const timestamp = now.toISOString().replace(/[:\-]|\.\d{3}/g, "");

  const headersWithDate: Record<string, string> = {
    ...headers,
    "x-amz-date": timestamp,
  };

  const payloadHash = await sha256FromArrayBuffer(payload);
  headersWithDate["x-amz-content-sha256"] = payloadHash;

  const canonicalRequest = getCanonicalRequest(
    method,
    uri,
    queryString,
    headersWithDate,
    payloadHash
  );

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalRequestHash = await sha256(canonicalRequest);
  const stringToSign = getStringToSign(
    timestamp,
    credentialScope,
    canonicalRequestHash
  );

  const signature = await createSignature(
    secretKey,
    dateStamp,
    region,
    service,
    stringToSign
  );

  const signedHeaders = Object.keys(headersWithDate)
    .map((key) => key.toLowerCase())
    .sort()
    .join(";");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    ...headersWithDate,
    Authorization: authorization,
  };
}
