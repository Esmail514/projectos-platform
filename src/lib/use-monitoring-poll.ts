"use client";

import { useEffect, useRef, useState } from "react";

export function useMonitoringPoll<T extends { success: boolean }>(url: string, intervalMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    let stopped = false;
    let needsAuthorization = false;
    let consecutiveFailures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;

    async function poll() {
      if (stopped || request || document.hidden) return;
      clearTimeout(timer);
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 10_000);
      let succeeded = false;
      setLoading(true);

      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (stopped) return;
        if (!response.ok) {
          needsAuthorization = response.status === 401 || response.status === 403;
          if (needsAuthorization) setData(null);
          setErrorStatus(response.status);
          return;
        }

        const payload: T = await response.json();
        if (stopped) return;
        if (payload.success !== true) {
          setErrorStatus(response.status);
          return;
        }

        needsAuthorization = false;
        succeeded = true;
        setData(payload);
        setErrorStatus(null);
      } catch {
        if (!stopped) setErrorStatus(0);
      } finally {
        clearTimeout(timeout);
        request = undefined;
        if (!stopped) {
          setLoading(false);
          consecutiveFailures = succeeded ? 0 : Math.min(consecutiveFailures + 1, 4);
          if (!document.hidden && !needsAuthorization) {
            timer = setTimeout(poll, Math.min(intervalMs * 2 ** consecutiveFailures, 60_000));
          }
        }
      }
    }

    function onVisibilityChange() {
      clearTimeout(timer);
      if (!document.hidden && !needsAuthorization) void poll();
    }

    refresh.current = () => void poll();
    document.addEventListener("visibilitychange", onVisibilityChange);
    void poll();

    return () => {
      stopped = true;
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      refresh.current = () => {};
    };
  }, [url, intervalMs]);

  return { data, errorStatus, loading, refresh: () => refresh.current() };
}
