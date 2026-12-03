import type { ContextValue } from "@/types/context";

// The selected browser module receives the existing app state, never a second
// React root or a separate auth/pricing provider.
export type SelectedToolProps = Pick<ContextValue,
  "user" | "setUser" | "setShowSignModal" | "setShowPricingModal"
> & { locale: string };
