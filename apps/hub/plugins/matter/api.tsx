import { pluginApi } from "../../web/sdk";
import type {
  BlindsCommand,
  BlindsSchedule,
  LightCommand,
  LightStatus,
  MatterOverview,
  ScheduledBlinds,
} from "./types.js";

const api = pluginApi("matter");

export const getOverview = () => api.get<MatterOverview>("status");
export const controlBlinds = (id: string, command: BlindsCommand) =>
  api.post<ScheduledBlinds>(`blinds/${id}`, command);
export const updateSchedule = (id: string, schedule: BlindsSchedule) =>
  api.patch<ScheduledBlinds>(`blinds/${id}/schedule`, schedule);
export const controlLight = (id: string, command: LightCommand) =>
  api.post<LightStatus>(`lights/${id}`, command);
