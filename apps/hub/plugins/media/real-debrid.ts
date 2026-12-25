import { errorMessage } from "../../server/sdk.js";
import type { RealDebridStatus } from "./types.js";

const USER_URL = "https://api.real-debrid.com/rest/1.0/user";
const CACHE_TTL_MS = 60_000;
const TIMEOUT_MS = 8_000;
const SECONDS_PER_DAY = 86_400;

export class RealDebrid {
  private cache?: { fetchedAt: number; status: RealDebridStatus };

  constructor(private readonly token: string) {}

  async getStatus(): Promise<RealDebridStatus> {
    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_TTL_MS) return this.cache.status;
    try {
      const response = await fetch(USER_URL, {
        headers: { Authorization: `Bearer ${this.token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const user = (await response.json()) as {
        username?: string;
        type?: string;
        premium?: number;
      };
      const status: RealDebridStatus = {
        online: true,
        username: user.username,
        accountType: user.type,
        premiumDaysLeft:
          user.premium === undefined ? undefined : Math.floor(user.premium / SECONDS_PER_DAY),
      };
      this.cache = { fetchedAt: Date.now(), status };
      return status;
    } catch (err) {
      return { online: false, error: errorMessage(err) };
    }
  }
}
