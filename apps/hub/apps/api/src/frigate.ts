import type { FrigateActivity, FrigateEventSummary } from "@hub/shared";
import type { Config } from "./config.js";
import type { MqttBridge, MqttMessage } from "./mqtt.js";
import type { Notifier } from "./notifier.js";

const EVENTS_TOPIC = "frigate/events";
const SNAPSHOTS_TOPIC = "frigate/+/+/snapshot";
const MAX_RECENT_EVENTS = 50;
const MAX_SNAPSHOTS = 24;

interface FrigateEventPayload {
  type?: string;
  after?: {
    id?: string;
    camera?: string;
    label?: string;
    sub_label?: string | [string, number] | null;
  };
}

interface StoredSnapshot {
  camera: string;
  label: string;
  image: Buffer;
  version: number;
  receivedAt: string | null;
}

function isJpeg(data: Buffer): boolean {
  return data.length > 2 && data[0] === 0xff && data[1] === 0xd8;
}

export class FrigateService {
  private events: FrigateEventSummary[] = [];
  private snapshots = new Map<string, StoredSnapshot>();
  private nextVersion = Date.now();

  constructor(
    private readonly config: Config,
    private readonly mqtt: MqttBridge,
    private readonly notifier: Notifier,
  ) {}

  start(): void {
    this.mqtt.subscribe(EVENTS_TOPIC, (message) => void this.handleEvent(message));
    this.mqtt.subscribe(SNAPSHOTS_TOPIC, (message) => this.handleSnapshot(message));
  }

  getActivity(): FrigateActivity {
    return {
      events: [...this.events],
      snapshots: [...this.snapshots.values()]
        .map(({ image: _image, ...summary }) => summary)
        .sort((a, b) => b.version - a.version),
    };
  }

  getSnapshotImage(camera: string, label: string): Buffer | undefined {
    return this.snapshots.get(`${camera}/${label}`)?.image;
  }

  private handleSnapshot({ topic, payload, retained }: MqttMessage): void {
    const [, camera, label] = topic.split("/");
    const key = `${camera}/${label}`;
    if (!isJpeg(payload)) return;
    if (!this.snapshots.has(key) && this.snapshots.size >= MAX_SNAPSHOTS) return;
    if (this.snapshots.get(key)?.image.equals(payload)) return;
    this.snapshots.set(key, {
      camera,
      label,
      image: payload,
      version: this.nextVersion++,
      receivedAt: retained ? null : new Date().toISOString(),
    });
  }

  private async handleEvent({ payload }: MqttMessage): Promise<void> {
    let event: FrigateEventPayload;
    try {
      event = JSON.parse(payload.toString("utf8")) as FrigateEventPayload;
    } catch {
      console.warn("[frigate] ignored an event with invalid JSON");
      return;
    }

    const after = event.after;
    if (event.type !== "new" || !after?.camera || !after.label) return;

    const summary: FrigateEventSummary = {
      id: after.id ?? crypto.randomUUID(),
      type: event.type,
      camera: after.camera,
      label: after.label,
      subLabel: Array.isArray(after.sub_label) ? after.sub_label[0] : after.sub_label,
      receivedAt: new Date().toISOString(),
      announced: false,
    };
    this.events.unshift(summary);
    this.events.length = Math.min(this.events.length, MAX_RECENT_EVENTS);

    if (after.camera === this.config.doorbellCamera && after.label === this.config.doorbellLabel) {
      summary.announced = await this.announceDoorbell();
    }
  }

  private async announceDoorbell(): Promise<boolean> {
    try {
      await this.notifier.send({
        mode: "announce",
        message: this.config.doorbellMessage,
        urgent: true,
        source: "doorbell",
      });
      return true;
    } catch {
      return false;
    }
  }
}
