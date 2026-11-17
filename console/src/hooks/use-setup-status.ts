"use client";

import * as React from "react";
import { getApiUrl } from "@/lib/runtime-config";

export interface SetupStatus {
  initialized: boolean;
  appName: string;
  logoPath: string | null;
}

/**
 * Whether this instance has completed first-run setup.
 *
 * `initialized === null` means "unknown" -- either still loading or the request
 * failed. Callers must NOT redirect on null: a backend hiccup would otherwise
 * bounce signed-in users into the installer.
 *
 * Cached in a module-level promise so the several entry points that gate on
 * this (both session providers and both login pages) share one request.
 *
 * Deliberately a raw fetch rather than the api() client: api()'s 401 handler
 * hard-redirects to /system/login, which would fight the gate it feeds.
 */
let cached: Promise<SetupStatus> | null = null;

function fetchSetupStatus(): Promise<SetupStatus> {
  cached ??= fetch(`${getApiUrl()}/system/setup/status`, {
    headers: { "x-device-type": "website" },
  })
    .then((response) => {
      if (!response.ok) throw new Error(`Setup status failed (${response.status})`);
      return response.json() as Promise<SetupStatus>;
    })
    .catch((error) => {
      // Do not memoize a failure: let the next mount retry.
      cached = null;
      throw error;
    });
  return cached;
}

/** Clears the cache, e.g. right after the wizard completes. */
export function invalidateSetupStatus() {
  cached = null;
}

export function useSetupStatus(): {
  initialized: boolean | null;
  status: SetupStatus | null;
} {
  const [status, setStatus] = React.useState<SetupStatus | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchSetupStatus()
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch(() => {
        // Stays null -> unknown -> no redirect.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { initialized: status ? status.initialized : null, status };
}
