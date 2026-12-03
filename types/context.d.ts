import { ReactNode } from "react";
import { User } from "./user";
import type { CheckoutAnalyticsContext } from "@/lib/analytics";

export interface ContextValue {
  theme: string;
  setTheme: (theme: string) => void;
  showSignModal: boolean;
  setShowSignModal: (show: boolean) => void;
  showPricingModal: boolean;
  setShowPricingModal: (show: boolean) => void;
  pricingModalContext: CheckoutAnalyticsContext | null;
  setPricingModalContext: (context: CheckoutAnalyticsContext | null) => void;
  user: User | null;
  setUser: (user: User | null) => void;
  showFeedback: boolean;
  setShowFeedback: (show: boolean) => void;
  [propName: string]: any;
}
