import { useEffect } from "react";
import { hubApi } from "./api";
import { AlertBanners } from "./components/AlertBanners";
import { Header } from "./components/Header";
import { SectionView } from "./components/SectionView";
import { Sidebar } from "./components/Sidebar";
import { useHash } from "./hooks/useHash";
import { HubContext } from "./hooks/useHub";
import { usePolling } from "./hooks/usePolling";
import { findPluginSection } from "./plugin";
import { SECTIONS, sectionUrl } from "./sections";

const REFRESH_MS = 15_000;

export function App() {
  const { data: status, error, loading } = usePolling(hubApi.getStatus, REFRESH_MS);
  const hash = useHash();
  const hubTitle = status?.title ?? "Homelab Hub";
  const plugins = status?.plugins ?? [];

  const used = new Set(plugins.map(({ id }) => findPluginSection(id)));
  const sections = SECTIONS.filter(
    ({ id }) => !status || id === "overview" || id === "system" || used.has(id),
  );
  const current = sections.find(({ id }) => sectionUrl(id) === hash) ?? sections[0];
  const failing = new Set(
    plugins.filter((plugin) => plugin.error).map(({ id }) => findPluginSection(id)),
  );

  useEffect(() => {
    document.title = `${current.label} · ${hubTitle}`;
  }, [current.label, hubTitle]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [current.id]);

  return (
    <div className="shell">
      <Sidebar
        title={hubTitle}
        sections={sections}
        current={current.id}
        failing={failing}
        links={status?.links ?? []}
      />
      <div className="page">
        <Header title={current.label} status={status} error={error} refreshing={loading} />
        {status && (
          <HubContext value={status}>
            <AlertBanners alerts={status.alerts} />
            <SectionView key={current.id} section={current.id} status={status} />
          </HubContext>
        )}
      </div>
    </div>
  );
}
