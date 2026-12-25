import type { Store } from "../../server/sdk.js";
import type { DiffuserStatus } from "./types.js";

const REFILLED_OIL_PERCENT = 25;

interface OilReminderOptions {
  store: Store<{ lowOilAnnounced: boolean }>;
  getStatus(): Pick<DiffuserStatus, "oilPercent" | "isLowOnOil">;
  inQuietHours(): boolean;
  speak(message: string): Promise<unknown>;
}

export class OilReminder {
  private announced: boolean;

  constructor(private readonly options: OilReminderOptions) {
    this.announced = options.store.read()?.lowOilAnnounced ?? false;
  }

  async check(): Promise<void> {
    const { oilPercent, isLowOnOil } = this.options.getStatus();
    if (this.announced && oilPercent !== null && oilPercent >= REFILLED_OIL_PERCENT) {
      this.setAnnounced(false);
    }
    if (!isLowOnOil || this.announced || this.options.inQuietHours()) return;
    await this.options.speak(`The diffuser is low on oil (${oilPercent}% left).`);
    this.setAnnounced(true);
  }

  private setAnnounced(value: boolean): void {
    this.announced = value;
    this.options.store.write({ lowOilAnnounced: value });
  }
}
