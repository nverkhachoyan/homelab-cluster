import { pluginApi } from "../../web/sdk";
import type { DiffuserCommandRequest, DiffuserOverview, ScentAutomationConfig } from "./types.js";

const api = pluginApi("vangogh-diffuser");

export const getOverview = () => api.get<DiffuserOverview>("status");
export const sendCommand = (command: DiffuserCommandRequest) =>
  api.post<{ id: string }>("command", command);
export const updateAutomation = (patch: Partial<ScentAutomationConfig>) =>
  api.patch<ScentAutomationConfig>("automation", patch);
