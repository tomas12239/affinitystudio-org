export interface Config {
  accessKey: string;
  secretKey: string;
}

export interface Response {
  code: number;
  message: string;
  request_id: string;
  data?: any;
}

export const baseUrl = "https://api.klingai.com";

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";

function bytesToBase64(bytes: Uint8Array) {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const byte1 = bytes[i];
    const byte2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const byte3 = i + 2 < bytes.length ? bytes[i + 2] : 0;

    const enc1 = byte1 >> 2;
    const enc2 = ((byte1 & 3) << 4) | (byte2 >> 4);
    const enc3 = ((byte2 & 15) << 2) | (byte3 >> 6);
    const enc4 = byte3 & 63;

    output += BASE64_CHARS.charAt(enc1);
    output += BASE64_CHARS.charAt(enc2);
    output += i + 1 < bytes.length ? BASE64_CHARS.charAt(enc3) : "=";
    output += i + 2 < bytes.length ? BASE64_CHARS.charAt(enc4) : "=";
  }
  return output;
}

function base64UrlEncodeBytes(bytes: Uint8Array) {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function getToken(config: Config): Promise<string> {
  try {
    const now = Math.floor(Date.now() / 1000);

    // Create the JWT header and payload
    const header = {
      alg: "HS256",
      typ: "JWT",
    };

    const payload = {
      iss: config.accessKey,
      exp: now + 1800, // Current time + 30 minutes
      nbf: now - 5, // Current time - 5 seconds
    };

    // Encode header and payload
    const encodedHeader = base64UrlEncodeBytes(
      new TextEncoder().encode(JSON.stringify(header))
    );
    const encodedPayload = base64UrlEncodeBytes(
      new TextEncoder().encode(JSON.stringify(payload))
    );

    // Create the signature input
    const signatureInput = `${encodedHeader}.${encodedPayload}`;

    // Convert secret key to Uint8Array
    const keyData = new TextEncoder().encode(config.secretKey);
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyData,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );

    // Sign the input
    const signature = await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      new TextEncoder().encode(signatureInput)
    );

    // Convert signature to base64url
    const encodedSignature = base64UrlEncodeBytes(new Uint8Array(signature));

    // Combine to create the JWT
    const token = `${signatureInput}.${encodedSignature}`;

    return token;
  } catch (error) {
    console.error("Failed to generate JWT token:", error);
    throw error;
  }
}
