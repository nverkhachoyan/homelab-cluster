import { createContext, useContext } from "react";
import type { HubStatus } from "../../server/types.js";

export const HubContext = createContext<HubStatus | null>(null);

export function useHub(): HubStatus {
  const status = useContext(HubContext);
  if (!status) throw new Error("useHub only works inside a plugin card");
  return status;
}
