"use client";

import {
  ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";
import { cacheGet, cacheRemove } from "@/lib/cache";

import { CacheKey } from "@/services/constant";
import { ContextValue } from "@/types/context";
import { User } from "@/types/user";
import moment from "moment";
import useOneTapLogin from "@/hooks/useOneTapLogin";
import { useSession } from "next-auth/react";
import { captureFirstTouchAttribution } from "@/lib/first-touch-attribution";
import { collectDeviceInfo } from "@/lib/device-info";
import { reportBrandMigrationSignin } from "@/lib/brand-migration-client";
import {
  createCheckoutAnalyticsContext,
  inferPricingSource,
  trackAnalyticsEvent,
  trackPendingPurchaseFromReturn,
  trackSignUpCompletedOnce,
  type CheckoutAnalyticsContext,
} from "@/lib/analytics";

const AppContext = createContext({} as ContextValue);

export const useAppContext = () => useContext(AppContext);

export const AppContextProvider = ({ children }: { children: ReactNode }) => {
  const { data: session } = useSession();

  const [theme, setTheme] = useState<string>(() => {
    return process.env.NEXT_PUBLIC_DEFAULT_THEME || "light";
  });

  const [showSignModal, setShowSignModal] = useState<boolean>(false);
  const [showPricingModal, setShowPricingModalState] = useState<boolean>(false);
  const [pricingModalContext, setPricingModalContext] =
    useState<CheckoutAnalyticsContext | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const [showFeedback, setShowFeedback] = useState<boolean>(false);

  const oneTapEnabled =
    process.env.NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED === "true" &&
    Boolean(process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID);

  useOneTapLogin({
    enabled: oneTapEnabled,
    suppressed: showSignModal || showPricingModal,
  });

  const setShowPricingModal = (show: boolean) => {
    if (show) {
      const source = inferPricingSource();
      const context = createCheckoutAnalyticsContext({
        source,
        reason: source,
        pricing_surface: "modal",
        modal_variant: "default",
      });
      setPricingModalContext(context);
      trackAnalyticsEvent("PricingModalOpened", context);
    }
    setShowPricingModalState(show);
  };

  useEffect(() => {
    trackPendingPurchaseFromReturn();
  }, []);

  const fetchUserInfo = async function () {
    try {
      const resp = await fetch("/api/get-user-info", {
        method: "POST",
      });

      if (!resp.ok) {
        throw new Error("fetch user info failed with status: " + resp.status);
      }

      const { code, message, data } = await resp.json();
      if (code !== 0) {
        throw new Error(message);
      }

      setUser(data);
      trackSignUpCompletedOnce(data);
      updateInvite(data);
    } catch (e) {
      console.log("fetch user info failed");
    }
  };

  const reportUtmSourceIfNeed = async function () {
    try {
      const attribution = captureFirstTouchAttribution();
      const device = collectDeviceInfo();
      const resp = await fetch("/api/update-user-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attribution, device }),
      });
      // 不关心结果，只要触发一次即可
    } catch (e) {
      // ignore
    }
  };

  const updateInvite = async (user: User) => {
    try {
      if (user.invited_by) {
        // user already been invited
        console.log("user already been invited", user.invited_by);
        return;
      }

      const inviteCode = cacheGet(CacheKey.InviteCode);
      if (!inviteCode) {
        // no invite code
        return;
      }

      const userCreatedAt = moment(user.created_at).unix();
      const currentTime = moment().unix();
      const timeDiff = Number(currentTime - userCreatedAt);

      if (timeDiff <= 0 || timeDiff > 7200) {
        // user created more than 2 hours
        console.log("user created more than 2 hours");
        return;
      }

      // update invite relation
      console.log("update invite", inviteCode, user.uuid);
      const req = {
        invite_code: inviteCode,
        user_uuid: user.uuid,
      };
      const resp = await fetch("/api/update-invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(req),
      });
      if (!resp.ok) {
        throw new Error("update invite failed with status: " + resp.status);
      }
      const { code, message, data } = await resp.json();
      if (code !== 0) {
        throw new Error(message);
      }

      setUser((current) => current ? { ...current, invited_by: data.invited_by } : current);
      cacheRemove(CacheKey.InviteCode);
    } catch (e) {
      console.log("update invite failed: ", e);
    }
  };

  useEffect(() => {
    if (session && session.user) {
      fetchUserInfo();
      reportUtmSourceIfNeed();
      reportBrandMigrationSignin();
    }
  }, [session]);

  return (
    <AppContext.Provider
      value={{
        theme,
        setTheme,
        showSignModal,
        setShowSignModal,
        showPricingModal,
        setShowPricingModal,
        pricingModalContext,
        setPricingModalContext,
        user,
        setUser,
        showFeedback,
        setShowFeedback,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};
