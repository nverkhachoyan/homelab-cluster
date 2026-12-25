import { api } from "./api";
import { BackupsCard } from "./cards/BackupsCard";
import { ClimateCard } from "./cards/ClimateCard";
import { DailyFocusCard } from "./cards/DailyFocusCard";
import { EchoCard } from "./cards/EchoCard";
import { FrigateCard } from "./cards/FrigateCard";
import { MediaCard } from "./cards/MediaCard";
import { NetworkCard } from "./cards/NetworkCard";
import { SmartHomeCard } from "./cards/SmartHomeCard";
import { SolarCard } from "./cards/SolarCard";
import { AlertBanners } from "./components/AlertBanners";
import { Header } from "./components/Header";
import { usePolling } from "./hooks/usePolling";

export function App() {
  const status = usePolling(api.getStatus, 15_000);
  const climate = usePolling(api.getClimate, 15_000);
  const alerts = status.data?.alerts ?? [];
  const alexa = usePolling(api.getAlexaDevices, 60_000);

  return (
    <div className="shell">
      <Header status={status.data} error={status.error} refreshing={status.loading} />
      <AlertBanners alerts={alerts} />
      <main className="grid">
        <DailyFocusCard />
        <MediaCard />
        <EchoCard alexa={alexa} status={status.data} />
        <ClimateCard
          climate={climate}
          quietHours={status.data?.quietHours ?? ""}
          isLowOnOil={alerts.some((alert) => alert.kind === "low-oil")}
        />
        <FrigateCard />
        <SmartHomeCard alexa={alexa} />
        <NetworkCard />
        <SolarCard />
        <BackupsCard />
      </main>
    </div>
  );
}
