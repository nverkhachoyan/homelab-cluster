import assert from "node:assert/strict";
import { test } from "node:test";
import type { Config } from "./config.js";
import { FrigateService } from "./frigate.js";
import { topicMatches, type MqttBridge, type MqttMessage } from "./mqtt.js";
import type { Notification, Notifier } from "./notifier.js";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

function setup() {
  const handlers = new Map<string, (message: MqttMessage) => void>();
  const sent: Notification[] = [];
  const mqtt = {
    subscribe: (filter: string, handler: (message: MqttMessage) => void) =>
      handlers.set(filter, handler),
  } as unknown as MqttBridge;
  const notifier = {
    send: async (notification: Notification) => {
      sent.push(notification);
      return { status: "sent" };
    },
  } as unknown as Notifier;
  const config = {
    doorbellCamera: "doorbell",
    doorbellLabel: "doorbell",
    doorbellMessage: "Ding",
  } as Config;
  const frigate = new FrigateService(config, mqtt, notifier);
  frigate.start();
  const receive = (topic: string, payload: Buffer, retained = false) => {
    for (const [filter, handler] of handlers) {
      if (topicMatches(filter, topic)) handler({ topic, payload, retained });
    }
  };
  return { frigate, sent, receive };
}

test("topic filters match single-level wildcards only", () => {
  assert.equal(topicMatches("frigate/+/+/snapshot", "frigate/doorbell/person/snapshot"), true);
  assert.equal(topicMatches("frigate/+/+/snapshot", "frigate/doorbell/snapshot"), false);
  assert.equal(topicMatches("frigate/events", "frigate/events"), true);
});

test("announces doorbell rings and records detections", async () => {
  const { frigate, sent, receive } = setup();
  const event = (type: string, label: string) =>
    Buffer.from(JSON.stringify({ type, after: { id: label, camera: "doorbell", label } }));
  receive("frigate/events", event("new", "person"));
  receive("frigate/events", event("update", "person"));
  receive("frigate/events", event("new", "doorbell"));
  receive("frigate/events", Buffer.from("not json"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].urgent, true);
  const { events } = frigate.getActivity();
  assert.deepEqual(events.map((e) => [e.label, e.announced]), [
    ["doorbell", true],
    ["person", false],
  ]);
});

test("keeps the latest JPEG for each camera and label", () => {
  const { frigate, receive } = setup();
  receive("frigate/doorbell/person/snapshot", JPEG, true);
  receive("frigate/doorbell/car/snapshot", Buffer.from("<html>"));
  const [snapshot, ...rest] = frigate.getActivity().snapshots;
  assert.equal(rest.length, 0);
  assert.equal(snapshot.receivedAt, null);
  assert.equal("image" in snapshot, false);
  assert.deepEqual(frigate.getSnapshotImage("doorbell", "person"), JPEG);
  assert.equal(frigate.getSnapshotImage("doorbell", "car"), undefined);
});
