import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const nextConfig = await readFile(
  new URL("../next.config.mjs", import.meta.url),
  "utf8",
);
const signModal = await readFile(
  new URL("../components/sign/modal.tsx", import.meta.url),
  "utf8",
);
const signForm = await readFile(
  new URL("../components/sign/form.tsx", import.meta.url),
  "utf8",
);

test("Google sign-in remains enabled when Cloudflare builds without local env files", () => {
  assert.match(
    nextConfig,
    /NEXT_PUBLIC_AUTH_GOOGLE_ENABLED:\s*process\.env\.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED \?\? "true"/,
  );
  assert.match(
    nextConfig,
    /NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED:\s*process\.env\.NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED \?\? "true"/,
  );
  assert.match(
    nextConfig,
    /NEXT_PUBLIC_AUTH_GOOGLE_ID:[\s\S]*?795569333990-f77bnphludfrbjlub5s02m9g8qr2uv7a\.apps\.googleusercontent\.com/,
  );
});

test("Google sign-in actions remain visible in the modal and sign-in page", () => {
  for (const component of [signModal, signForm]) {
    assert.doesNotMatch(
      component,
      /NEXT_PUBLIC_AUTH_GOOGLE_ENABLED\s*===\s*["']true["']/,
    );
    assert.match(component, /signIn\(["']google["']/);
  }
});
