import { expect, test } from "@playwright/test";

test("CIMD metadata declares the direct canonical client ID", async ({
  request,
}) => {
  const response = await request.get("/.well-known/oauth-cimd/");

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/json");

  const metadata = (await response.json()) as {
    client_id: string;
    redirect_uris: string[];
  };
  const clientIdUrl = new URL(metadata.client_id);

  expect(clientIdUrl.pathname).toBe("/.well-known/oauth-cimd/");
  expect(metadata.redirect_uris).toContain(
    `${clientIdUrl.origin}/api/huggingface/oauth/callback`,
  );
});
