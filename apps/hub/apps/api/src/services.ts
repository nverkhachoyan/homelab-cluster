import { AlertService } from "./alerts.js";
import { AlexaService } from "./alexa.js";
import type { Config } from "./config.js";
import { DiffuserService } from "./diffuser.js";
import { FrigateService } from "./frigate.js";
import { MediaService } from "./media.js";
import { MqttBridge } from "./mqtt.js";
import { NetworkService } from "./network.js";
import { Notifier } from "./notifier.js";
import { NotionTasksService } from "./notion.js";
import { ThermostatService } from "./thermostat.js";

export type Services = ReturnType<typeof createServices>;

export function createServices(config: Config) {
  const alexa = new AlexaService(config);
  const mqtt = new MqttBridge(config);
  const notifier = new Notifier(config, alexa);
  const frigate = new FrigateService(config, mqtt, notifier);
  const diffuser = new DiffuserService(config, mqtt);
  const alerts = new AlertService(config, diffuser, notifier);
  const thermostat = new ThermostatService(config);
  const network = new NetworkService(config);
  const media = new MediaService(config);
  const notionTasks = new NotionTasksService(config);
  return {
    alexa,
    mqtt,
    notifier,
    frigate,
    diffuser,
    alerts,
    thermostat,
    network,
    media,
    notionTasks,
  };
}

export function startServices(services: Services): void {
  const { alexa, mqtt, frigate, diffuser, alerts, thermostat } = services;
  thermostat.onHvacActivated((action) => void diffuser.handleHvacActivated(action));
  alexa.start();
  frigate.start();
  diffuser.start();
  mqtt.start();
  thermostat.start();
  alerts.start();
}

export function stopServices({ alerts, thermostat, mqtt, alexa }: Services): void {
  alerts.stop();
  thermostat.stop();
  mqtt.stop();
  alexa.stop();
}
