import type { JellyfinSession, MediaStatus } from "@hub/shared";
import type { Config } from "./config.js";

interface CachedRealDebrid {
  fetchedAt: number;
  data: MediaStatus["realDebrid"];
}

const RD_CACHE_TTL_MS = 60_000;

export class MediaService {
  private rdCache?: CachedRealDebrid;

  constructor(private readonly config: Config) {}

  async getStatus(): Promise<MediaStatus> {
    const [jellyfin, realDebrid] = await Promise.all([
      this.getJellyfinStatus(),
      this.getRealDebridStatus(),
    ]);
    return { jellyfin, realDebrid };
  }

  async triggerJellyfinScan(): Promise<void> {
    if (!this.config.jellyfinUrl || !this.config.jellyfinApiKey) {
      throw new Error("Jellyfin is not configured");
    }
    const res = await fetch(`${this.config.jellyfinUrl}/Library/Refresh`, {
      method: "POST",
      headers: this.jellyfinHeaders(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      throw new Error(`Jellyfin returned HTTP ${res.status}`);
    }
  }

  private jellyfinHeaders(): Record<string, string> {
    return { Authorization: `MediaBrowser Token="${this.config.jellyfinApiKey}"` };
  }

  private async getJellyfinStatus(): Promise<MediaStatus["jellyfin"]> {
    if (!this.config.jellyfinUrl || !this.config.jellyfinApiKey) {
      return {
        configured: false,
        online: false,
        movieCount: 0,
        seriesCount: 0,
        episodeCount: 0,
        activeSessions: [],
      };
    }

    const headers = this.jellyfinHeaders();
    try {
      const [countsRes, sessionsRes] = await Promise.all([
        fetch(`${this.config.jellyfinUrl}/Items/Counts`, {
          headers,
          signal: AbortSignal.timeout(5_000),
        }),
        fetch(`${this.config.jellyfinUrl}/Sessions`, {
          headers,
          signal: AbortSignal.timeout(5_000),
        }),
      ]);

      if (!countsRes.ok || !sessionsRes.ok) {
        throw new Error(`HTTP ${countsRes.status}/${sessionsRes.status}`);
      }

      const counts = (await countsRes.json()) as {
        MovieCount?: number;
        SeriesCount?: number;
        EpisodeCount?: number;
      };
      const rawSessions = (await sessionsRes.json()) as Array<{
        Id?: string;
        UserName?: string;
        Client?: string;
        DeviceName?: string;
        NowPlayingItem?: {
          Name?: string;
          SeriesName?: string;
          ParentIndexNumber?: number;
          IndexNumber?: number;
          RunTimeTicks?: number;
        };
        PlayState?: {
          PlayMethod?: string;
          IsPaused?: boolean;
          PositionTicks?: number;
        };
      }>;

      const activeSessions: JellyfinSession[] = rawSessions
        .filter((s) => Boolean(s.NowPlayingItem))
        .map((s) => {
          const item = s.NowPlayingItem!;
          const play = s.PlayState ?? {};
          const runtime = item.RunTimeTicks ?? 0;
          const pos = play.PositionTicks ?? 0;
          const progressPercent =
            runtime > 0 ? Math.min(100, Math.round((pos / runtime) * 100)) : 0;

          let title = item.Name ?? "Unknown";
          let subtitle: string | undefined;
          if (item.SeriesName) {
            title = item.SeriesName;
            const ep =
              item.ParentIndexNumber != null && item.IndexNumber != null
                ? `S${String(item.ParentIndexNumber).padStart(2, "0")}E${String(item.IndexNumber).padStart(2, "0")} · `
                : "";
            subtitle = `${ep}${item.Name ?? ""}`;
          }

          return {
            id: s.Id ?? `${s.UserName}-${title}`,
            user: s.UserName ?? "Unknown",
            client: s.Client ?? "Jellyfin",
            device: s.DeviceName ?? "Device",
            title,
            subtitle,
            playMethod: play.PlayMethod ?? "DirectPlay",
            isPaused: Boolean(play.IsPaused),
            progressPercent,
          };
        });

      return {
        configured: true,
        online: true,
        movieCount: counts.MovieCount ?? 0,
        seriesCount: counts.SeriesCount ?? 0,
        episodeCount: counts.EpisodeCount ?? 0,
        activeSessions,
      };
    } catch (err) {
      return {
        configured: true,
        online: false,
        movieCount: 0,
        seriesCount: 0,
        episodeCount: 0,
        activeSessions: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async getRealDebridStatus(): Promise<MediaStatus["realDebrid"]> {
    if (!this.config.realDebridApiToken) {
      return { configured: false, online: false };
    }

    if (this.rdCache && Date.now() - this.rdCache.fetchedAt < RD_CACHE_TTL_MS) {
      return this.rdCache.data;
    }

    try {
      const res = await fetch("https://api.real-debrid.com/rest/1.0/user", {
        headers: { Authorization: `Bearer ${this.config.realDebridApiToken}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const user = (await res.json()) as {
        username?: string;
        type?: string;
        premium?: number;
        expiration?: string;
      };
      const data: MediaStatus["realDebrid"] = {
        configured: true,
        online: true,
        username: user.username,
        accountType: user.type,
        premiumDaysLeft:
          typeof user.premium === "number" ? Math.floor(user.premium / 86_400) : undefined,
        expiration: user.expiration,
      };
      this.rdCache = { fetchedAt: Date.now(), data };
      return data;
    } catch (err) {
      return {
        configured: true,
        online: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
