"use client";

import { getProviders } from "next-auth/react";
import { useEffect, useState } from "react";

type AvailableAuthProviders = {
  google: boolean;
  github: boolean;
};

export function useAvailableAuthProviders(): AvailableAuthProviders {
  const [available, setAvailable] = useState<AvailableAuthProviders>({
    // Google is this site's primary login path. Keep the control stable during
    // hydration, then reconcile it with Auth.js' runtime provider registry.
    google: true,
    github: process.env.NEXT_PUBLIC_AUTH_GITHUB_ENABLED === "true",
  });

  useEffect(() => {
    let active = true;

    void getProviders()
      .then((providers) => {
        if (!active || !providers) return;
        setAvailable({
          google: Boolean(providers.google),
          github: Boolean(providers.github),
        });
      })
      .catch(() => {
        // Keep the primary sign-in control visible during a transient provider
        // discovery failure so the modal never collapses to an empty state.
      });

    return () => {
      active = false;
    };
  }, []);

  return available;
}
