export interface HubEvents {
  "hvac-started": { action: "heating" | "cooling" };
}

export type EventListener<Name extends keyof HubEvents> = (event: HubEvents[Name]) => unknown;

export class EventBus {
  private listeners = new Map<keyof HubEvents, Array<(event: never) => unknown>>();

  on<Name extends keyof HubEvents>(name: Name, listener: EventListener<Name>): void {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  }

  emit<Name extends keyof HubEvents>(name: Name, event: HubEvents[Name]): void {
    for (const listener of this.listeners.get(name) ?? []) {
      Promise.resolve()
        .then(() => (listener as EventListener<Name>)(event))
        .catch((err: unknown) => console.error(`[events] a ${name} listener failed:`, err));
    }
  }
}
