import { useEffect, useRef, useState } from 'react';

export interface AlertSummary {
  unreadCount: number;
  items: { id: string; title: string; createdAt: string }[];
}

export function useAlertSummary(streamUrl = '/api/v1/alerts/stream', summaryUrl = '/api/v1/alerts/summary') {
  const [summary, setSummary] = useState<AlertSummary>({ unreadCount: 0, items: [] });
  const inFlight = useRef(false);
  const dirty = useRef(false);
  const burstTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchSummary() {
      if (inFlight.current) {
        dirty.current = true;
        return;
      }
      inFlight.current = true;
      try {
        const res = await fetch(summaryUrl, { credentials: 'include', signal: controller.signal });
        if (res.ok && active) {
          const data = (await res.json()) as AlertSummary;
          setSummary(data);
        }
      } catch {
        // Ignore abort/transient errors; next ready/event will resync
      } finally {
        inFlight.current = false;
        if (dirty.current && active) {
          dirty.current = false;
          void fetchSummary();
        }
      }
    }

    function scheduleRefresh() {
      if (inFlight.current) {
        dirty.current = true;
        return;
      }
      if (burstTimer.current !== null) return;
      burstTimer.current = window.setTimeout(() => {
        burstTimer.current = null;
        void fetchSummary();
      }, 100);
    }

    const source = new EventSource(streamUrl, { withCredentials: true });
    source.addEventListener('ready', () => void fetchSummary());
    source.addEventListener('changed', scheduleRefresh);
    source.addEventListener('unauthorized', () => source.close());

    return () => {
      active = false;
      if (burstTimer.current !== null) window.clearTimeout(burstTimer.current);
      controller.abort();
      source.close();
    };
  }, [streamUrl, summaryUrl]);

  return summary;
}
