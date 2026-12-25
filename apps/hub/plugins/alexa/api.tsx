import { pluginApi } from "../../web/sdk";
import type {
  AlexaOverview,
  LightState,
  SmarthomeActionRequest,
  SmarthomeActionResponse,
} from "./types.js";

const api = pluginApi("alexa");

export const getOverview = () => api.get<AlexaOverview>("devices");
export const getLightState = (entityId: string) =>
  api.get<LightState>(`smarthome/${encodeURIComponent(entityId)}/light`);
export const controlSmarthome = (action: SmarthomeActionRequest) =>
  api.post<SmarthomeActionResponse>("smarthome", action);
