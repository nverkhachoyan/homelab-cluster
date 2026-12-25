import type { HubAlert, HubAlertKind } from "@hub/shared";
import { BluetoothOff, Droplets, type LucideIcon } from "lucide-react";

const ICONS: Record<HubAlertKind, LucideIcon> = {
  "bridge-offline": BluetoothOff,
  "low-oil": Droplets,
};

export function AlertBanners({ alerts }: { alerts: HubAlert[] }) {
  return alerts.map(({ kind, message }) => {
    const Icon = ICONS[kind];
    return (
      <div key={kind} className="alert-banner" role="alert">
        <Icon size={16} />
        {message}
      </div>
    );
  });
}
