import { pluginApi } from "../../web/sdk";
import type { BlindsCommand, BlindsSchedule, MatterOverview, ScheduledBlinds } from "./types.js";

const api = pluginApi("matter");

export const getOverview = () => api.get<MatterOverview>("status");
export const controlBlinds = (id: string, command: BlindsCommand) =>
  api.post<ScheduledBlinds>(`blinds/${id}`, command);
export const updateSchedule = (id: string, schedule: BlindsSchedule) =>
  api.patch<ScheduledBlinds>(`blinds/${id}/schedule`, schedule);
