import { pluginApi } from "../../web/sdk";
import type { AlexaOverview } from "./types.js";

const api = pluginApi("alexa");

export const getOverview = () => api.get<AlexaOverview>("devices");
