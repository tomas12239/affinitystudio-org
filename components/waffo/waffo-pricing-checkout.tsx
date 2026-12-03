"use client";

import { ArrowRight, Loader } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import catalog from "@/data/waffo-product-catalog.json";

export function WaffoPricingCheckout({
  productId,
  isAuthenticated,
  onRequireLogin,
  featured = false,
}: {
  productId: string;
  isAuthenticated: boolean;
  onRequireLogin: () => void;
  featured?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const isPublished = catalog.products.some(
    (product) =>
      product.businessProductId === productId && Boolean(product.waffoProductId),
  );

  if (!isPublished) return null;

  const openCheckout = async () => {
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    try {
      setLoading(true);
      const response = await fetch("/api/waffo/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: productId }),
      });
      const payload = await response.json();
      if (!response.ok || payload.code !== 0 || !payload.data?.checkout_url) {
        throw new Error(payload.message || "Checkout failed");
      }
      window.location.assign(payload.data.checkout_url);
    } catch (error) {
      console.error("[Waffo][Checkout] failed", error);
      toast.error("Unable to open secure checkout");
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      disabled={loading}
      onClick={openCheckout}
      className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-md shadow-emerald-700/20 transition hover:-translate-y-0.5 hover:bg-emerald-700 hover:shadow-lg disabled:cursor-wait disabled:opacity-70 ${
        featured ? "ring-2 ring-emerald-200 ring-offset-2 ring-offset-black" : ""
      }`}
    >
      {loading ? <Loader className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
      <span>{loading ? "Opening secure checkout…" : "Buy now"}</span>
    </button>
  );
}
