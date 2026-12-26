import { pluginApi } from "../../web/sdk";
import type { BlindsCommand, BlindsStatus, MatterOverview } from "./types.js";

const api = pluginApi("matter");

export const getOverview = () => api.get<MatterOverview>("status");
export const controlBlinds = (id: string, command: BlindsCommand) =>
  api.post<BlindsStatus>(`blinds/${id}`, command);
