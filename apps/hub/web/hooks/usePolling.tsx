import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { errorMessage } from "../lib/format";

interface RefreshContextValue {
  version: number;
  refreshAll(): void;
}

const RefreshContext = createContext<RefreshContextValue>({ version: 0, refreshAll: () => {} });

export function RefreshProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const refreshAll = useCallback(() => setVersion((v) => v + 1), []);
  return <RefreshContext value={{ version, refreshAll }}>{children}</RefreshContext>;
}

export function useRefreshAll(): () => void {
  return useContext(RefreshContext).refreshAll;
}

export interface Polled<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  setData(update: T | ((prev: T | null) => T | null)): void;
  refresh(): Promise<T | null>;
}

/** The last answers, so a page shows them at once when it opens again. */
const lastAnswers = new WeakMap<() => Promise<unknown>, unknown>();

export function usePolling<T>(fetcher: () => Promise<T>, intervalMs: number): Polled<T> {
  const { version } = useContext(RefreshContext);
  const [data, setData] = useState<T | null>(() => (lastAnswers.get(fetcher) as T) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    try {
      const next = await fetcher();
      if (request !== latestRequest.current) return next;
      setData(next);
      setError(null);
      return next;
    } catch (err) {
      if (request === latestRequest.current) setError(errorMessage(err, "Failed to load"));
      return null;
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [fetcher]);

  useEffect(() => {
    void refresh();
    const refreshIfVisible = () => {
      if (!document.hidden) void refresh();
    };
    const timer = window.setInterval(refreshIfVisible, intervalMs);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refresh, intervalMs, version]);

  useEffect(() => {
    if (data !== null) lastAnswers.set(fetcher, data);
  }, [fetcher, data]);

  return { data, error, loading, setData, refresh };
}
