"use client";

import { PayPalScriptProvider } from "@paypal/react-paypal-js";
import { ReactNode, createContext, useContext, useEffect, useState } from "react";
import type { PayPalCheckoutMode } from "./paypal-three-entry-types";

const paypalConfigRequests = new Map<string, Promise<string>>();

function loadPayPalClientId(configEndpoint: string) {
  const existing = paypalConfigRequests.get(configEndpoint);
  if (existing) return existing;

  const request = fetch(configEndpoint)
    .then(async (response) => {
      const payload = await response.json();
      const value = payload?.data?.client_id || payload?.client_id;
      if (!response.ok || !value) throw new Error("PayPal client id unavailable");
      return String(value);
    })
    .catch((error) => {
      paypalConfigRequests.delete(configEndpoint);
      throw error;
    });

  paypalConfigRequests.set(configEndpoint, request);
  return request;
}

export function preloadPayPalCardFields(configEndpoint = "/api/paypal/config") {
  if (typeof document !== "undefined") {
    for (const href of ["https://www.paypal.com", "https://www.paypalobjects.com"]) {
      if (!document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
        const link = document.createElement("link");
        link.rel = "preconnect";
        link.href = href;
        document.head.appendChild(link);
      }
    }
  }

  return loadPayPalClientId(configEndpoint);
}

type PayPalSdkState = {
  mode: PayPalCheckoutMode;
  status: "loading" | "ready" | "error";
};

const PayPalThreeEntrySdkContext = createContext<PayPalSdkState | null>(null);

export function usePayPalThreeEntrySdk() {
  return useContext(PayPalThreeEntrySdkContext);
}

function normalizeLocale(locale: string) {
  const map: Record<string, string> = {
    de: "de_DE", en: "en_US", es: "es_ES", fr: "fr_FR", it: "it_IT",
    ja: "ja_JP", ko: "ko_KR", pt: "pt_BR", zh: "zh_CN",
  };
  return map[locale.toLowerCase()] || "en_US";
}
export function PayPalThreeEntrySdkProvider({
  children,
  mode,
  locale,
  configEndpoint = "/api/paypal/config",
}: {
  children: ReactNode;
  mode: PayPalCheckoutMode;
  locale: string;
  configEndpoint?: string;
}) {
  const configKey = `${configEndpoint}:${mode}:${locale}`;
  const [clientConfig, setClientConfig] = useState<{
    key: string;
    clientId: string;
  } | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setErrorKey(null);
    preloadPayPalCardFields(configEndpoint)
      .then((clientId) => {
        if (active) setClientConfig({ key: configKey, clientId });
      })
      .catch(() => {
        if (active) setErrorKey(configKey);
      });
    return () => { active = false; };
  }, [configEndpoint, configKey]);

  if (errorKey === configKey) {
    return (
      <PayPalThreeEntrySdkContext.Provider value={{ mode, status: "error" }}>
        {children}
      </PayPalThreeEntrySdkContext.Provider>
    );
  }

  if (!clientConfig || clientConfig.key !== configKey) {
    return (
      <PayPalThreeEntrySdkContext.Provider value={{ mode, status: "loading" }}>
        {children}
      </PayPalThreeEntrySdkContext.Provider>
    );
  }

  return (
    <PayPalScriptProvider
      key={`${mode}:${clientConfig.clientId}:${locale}`}
      options={{
        clientId: clientConfig.clientId,
        components: mode === "order" ? "buttons,card-fields" : "buttons",
        currency: "USD",
        intent: mode === "subscription" ? "subscription" : "capture",
        locale: normalizeLocale(locale),
        vault: mode === "subscription",
      }}
    >
      <PayPalThreeEntrySdkContext.Provider value={{ mode, status: "ready" }}>
        {children}
      </PayPalThreeEntrySdkContext.Provider>
    </PayPalScriptProvider>
  );
}
