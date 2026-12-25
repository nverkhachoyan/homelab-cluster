import { TriangleAlert } from "lucide-react";
import type { HubAlert } from "../../server/types.js";
import { findPluginUi } from "../plugin";

export function AlertBanners({ alerts }: { alerts: HubAlert[] }) {
  return alerts.map(({ plugin, message }) => {
    const Icon = findPluginUi(plugin)?.icon ?? TriangleAlert;
    return (
      <div key={message} className="alert-banner" role="alert">
        <Icon size={16} />
        {message}
      </div>
    );
  });
}
