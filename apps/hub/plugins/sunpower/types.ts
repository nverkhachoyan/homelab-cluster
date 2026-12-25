export interface SolarStatus {
  online: boolean;
  error?: string;
  productionKw: number | null;
  todayKwh: number | null;
  lifetimeKwh: number | null;
  panelCount: number;
  activePanels: number;
  updatedAt?: string;
}
