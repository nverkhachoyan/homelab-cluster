import { errorMessage, type Logger } from "../../server/sdk.js";
import { retry, toNumber, type MatterClient } from "./matter-client.js";
import type { LightCommand, LightStatus } from "./types.js";

const ON_OFF = 6;
const LEVEL = 8;
const COLOR = 768;
const MAX_LEVEL = 254;
const HUE_SATURATION_MODE = 0;
const TEMPERATURE_MODE = 2;

const ATTRIBUTES = {
  on: "6/0",
  level: "8/0",
  hue: "768/0",
  saturation: "768/1",
  mireds: "768/7",
  mode: "768/8",
  minMireds: "768/16395",
  maxMireds: "768/16396",
} as const;

const INSTANTLY = { transitionTime: 0, optionsMask: 0, optionsOverride: 0 };

export interface LightOptions {
  name: string;
  nodeId: number;
  endpoint: number;
  client: MatterClient;
  log: Logger;
}

/** Matter counts white tones in mireds, which is a million divided by the kelvin. */
const convertTemperature = (value: number) => Math.round(1_000_000 / value);

function toBrightness(level: number | null): number | null {
  return level === null ? null : Math.max(1, Math.round((level / MAX_LEVEL) * 100));
}

export class Light {
  readonly id: string;
  private status: LightStatus;
  private commandCount = 0;

  constructor(private readonly options: LightOptions) {
    this.id = `${options.nodeId}-${options.endpoint}`;
    this.status = {
      id: this.id,
      name: options.name,
      online: false,
      on: false,
      brightness: null,
      hasColor: false,
      hue: null,
      kelvin: null,
      kelvinRange: null,
    };
  }

  getStatus(): LightStatus {
    return { ...this.status };
  }

  async refresh(): Promise<void> {
    const startedAt = this.commandCount;
    const status = await this.readStatus();
    // A command sent in the meantime makes this reading out of date.
    if (startedAt === this.commandCount) this.status = status;
  }

  async control(command: LightCommand): Promise<LightStatus> {
    this.commandCount += 1;
    await this.send(command);
    await this.refresh();
    return this.getStatus();
  }

  private async readStatus(): Promise<LightStatus> {
    const { client, nodeId, endpoint, name, log } = this.options;
    try {
      const paths = Object.values(ATTRIBUTES).map((attribute) => `${endpoint}/${attribute}`);
      const values = await retry(() => client.read(nodeId, paths));
      const read = (key: keyof typeof ATTRIBUTES) =>
        toNumber(values[`${endpoint}/${ATTRIBUTES[key]}`]);

      const mode = read("mode");
      const hue = read("hue");
      const mireds = read("mireds");
      const minMireds = read("minMireds");
      const maxMireds = read("maxMireds");
      return {
        ...this.status,
        online: true,
        on: values[`${endpoint}/${ATTRIBUTES.on}`] === true,
        brightness: toBrightness(read("level")),
        hasColor: hue !== null,
        hue:
          mode === HUE_SATURATION_MODE && hue !== null && read("saturation") !== 0
            ? Math.round((hue / MAX_LEVEL) * 360)
            : null,
        kelvin: mode === TEMPERATURE_MODE && mireds ? convertTemperature(mireds) : null,
        kelvinRange:
          minMireds && maxMireds
            ? { min: convertTemperature(maxMireds), max: convertTemperature(minMireds) }
            : null,
        updatedAt: new Date().toISOString(),
        error: undefined,
      };
    } catch (err) {
      const error = errorMessage(err);
      log.warn(`reading ${name} failed: ${error}`);
      return { ...this.status, online: false, error };
    }
  }

  private async send(command: LightCommand): Promise<void> {
    switch (command.action) {
      case "on":
        return this.invoke(ON_OFF, "On");
      case "off":
        return this.invoke(ON_OFF, "Off");
      case "brightness":
        return this.invoke(LEVEL, "MoveToLevelWithOnOff", {
          level: Math.round((command.brightness / 100) * MAX_LEVEL),
          ...INSTANTLY,
        });
      case "color":
        // Lights ignore color commands while they are off.
        await this.invoke(ON_OFF, "On");
        return this.invoke(COLOR, "MoveToHueAndSaturation", {
          hue: Math.round((command.hue / 360) * MAX_LEVEL),
          saturation: MAX_LEVEL,
          ...INSTANTLY,
        });
      case "white":
        await this.invoke(ON_OFF, "On");
        return this.invoke(COLOR, "MoveToColorTemperature", {
          colorTemperatureMireds: convertTemperature(command.kelvin),
          ...INSTANTLY,
        });
    }
  }

  private invoke(cluster: number, name: string, payload?: Record<string, unknown>): Promise<void> {
    const { client, nodeId, endpoint } = this.options;
    return client.invoke({ nodeId, endpoint, cluster, name, payload });
  }
}
