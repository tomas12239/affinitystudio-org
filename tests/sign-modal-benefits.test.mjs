import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const messages = JSON.parse(readFileSync("i18n/messages/en.json", "utf8"));
const modalSource = readFileSync("components/sign/modal.tsx", "utf8");

test("sign-in modal promises downloadable watermark-free images", () => {
  const copy = messages.sign_modal.benefit_image_models;

  assert.match(copy, /download/i);
  assert.match(copy, /watermark-free/i);
  assert.match(copy, /images/i);
  assert.match(
    modalSource,
    /defaultMessage: "Download watermark-free images in full quality"/,
  );
});

test("sign-in modal uses the Photo Tea brand", () => {
  assert.equal(messages.sign_modal.welcome_title, "Welcome to Photo Tea");
  assert.match(modalSource, /defaultMessage: "Welcome to Photo Tea"/);
  assert.doesNotMatch(modalSource, /Welcome to Seed Imagine/);
});
