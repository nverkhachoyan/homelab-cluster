import { useEffect } from "react";
import { hubApi } from "./api";
import { AlertBanners } from "./components/AlertBanners";
import { Header } from "./components/Header";
import { PluginCards } from "./components/PluginCards";
import { HubContext } from "./hooks/useHub";
import { usePolling } from "./hooks/usePolling";

const REFRESH_MS = 15_000;

export function App() {
  const { data: status, error, loading } = usePolling(hubApi.getStatus, REFRESH_MS);
  const title = status?.title;

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  return (
    <div className="shell">
      <Header status={status} error={error} refreshing={loading} />
      {status && (
        <HubContext value={status}>
          <AlertBanners alerts={status.alerts} />
          <main className="grid">
            <PluginCards plugins={status.plugins} />
          </main>
        </HubContext>
      )}
    </div>
  );
}
