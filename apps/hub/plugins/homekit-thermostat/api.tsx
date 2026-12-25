import { pluginApi } from "../../web/sdk";
import type {
  ThermostatControlRequest,
  ThermostatHistoryResponse,
  ThermostatStatus,
} from "./types.js";

const api = pluginApi("homekit-thermostat");

export const getStatus = () => api.get<ThermostatStatus>("status");
export const getHistory = () => api.get<ThermostatHistoryResponse>("history");
export const control = (request: ThermostatControlRequest) =>
  api.post<ThermostatStatus>("control", request);
