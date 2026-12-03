import { expect, test } from "@playwright/test";

import { isTrialVideoCountry } from "../../lib/trial-video-policy";
import {
  getEligibleNewUserTrialCredits,
  NEW_USER_TRIAL_IMAGE_ALLOWANCE,
} from "../../lib/new-user-trial";

test("all eligible new users receive 150 credits, enough for 15 images", () => {
  for (const countryCode of ["US", "CN", "IN", "", undefined, null]) {
    expect(getEligibleNewUserTrialCredits(countryCode)).toBe(150);
  }
  expect(NEW_USER_TRIAL_IMAGE_ALLOWANCE).toBe(15);
});

test("blocks free video trials in the seven excluded countries", () => {
  for (const countryCode of ["IN", "ID", "VN", "PH", "EG", "MM", "KH"]) {
    expect(isTrialVideoCountry(countryCode)).toBe(false);
  }
});

test("allows free video trials in other identified countries", () => {
  for (const countryCode of ["US", "GB", "BR", "CN", "PK", "ZA", "TH"]) {
    expect(isTrialVideoCountry(countryCode)).toBe(true);
  }
});

test("normalizes country codes and rejects missing country data", () => {
  expect(isTrialVideoCountry("  us ")).toBe(true);
  expect(isTrialVideoCountry(" in ")).toBe(false);
  expect(isTrialVideoCountry(undefined)).toBe(false);
  expect(isTrialVideoCountry(null)).toBe(false);
  expect(isTrialVideoCountry(" ")).toBe(false);
});

import { getVideoTrialPolicy } from "../../lib/trial-video-policy";

test("every eligible unpaid country receives Seed Fast and never Veo", () => {
  for (const country of ["US", "DE", "GB", "JP", "SG", "PK", "CN", "ET", "ZA"]) {
    expect(getVideoTrialPolicy(country)).toEqual({
      modelId: "seed-fast-video-1-0",
      resolution: "720p",
      duration: "8s",
      credits: 15,
      maxGenerations: 2,
    });
    expect(getVideoTrialPolicy(country, true)).toBeNull();
  }
  for (const country of ["IN", "ID", "VN", "PH", "EG", "MM", "KH", ""]) expect(getVideoTrialPolicy(country)).toBeNull();
  expect(getVideoTrialPolicy(" us ")?.modelId).toBe("seed-fast-video-1-0");
});
