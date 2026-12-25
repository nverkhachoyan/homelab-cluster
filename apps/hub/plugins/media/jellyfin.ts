import { errorMessage } from "../../server/sdk.js";
import type { JellyfinSession, JellyfinStatus } from "./types.js";

const TIMEOUT_MS = 5_000;

interface ItemCounts {
  MovieCount?: number;
  SeriesCount?: number;
  EpisodeCount?: number;
}

interface PlayingItem {
  Name?: string;
  SeriesName?: string;
  ParentIndexNumber?: number;
  IndexNumber?: number;
  RunTimeTicks?: number;
}

export interface RawSession {
  Id?: string;
  UserName?: string;
  Client?: string;
  DeviceName?: string;
  NowPlayingItem?: PlayingItem;
  PlayState?: { PlayMethod?: string; IsPaused?: boolean; PositionTicks?: number };
}

export interface JellyfinSettings {
  url: string;
  apiKey: string;
}

function describeItem(item: PlayingItem): { title: string; subtitle?: string } {
  const name = item.Name ?? "Unknown";
  if (!item.SeriesName) return { title: name };
  const { ParentIndexNumber: season, IndexNumber: episode } = item;
  if (season == null || episode == null) return { title: item.SeriesName, subtitle: name };
  const pad = (value: number) => String(value).padStart(2, "0");
  return { title: item.SeriesName, subtitle: `S${pad(season)}E${pad(episode)} · ${name}` };
}

export function parseSession(session: RawSession): JellyfinSession | null {
  const item = session.NowPlayingItem;
  if (!item) return null;
  const { PlayMethod, IsPaused, PositionTicks = 0 } = session.PlayState ?? {};
  const { title, subtitle } = describeItem(item);
  return {
    id: session.Id ?? `${session.UserName}-${title}`,
    user: session.UserName ?? "Unknown",
    client: session.Client ?? "Jellyfin",
    device: session.DeviceName ?? "Device",
    title,
    subtitle,
    playMethod: PlayMethod ?? "DirectPlay",
    isPaused: Boolean(IsPaused),
    progressPercent: item.RunTimeTicks
      ? Math.min(100, Math.round((PositionTicks / item.RunTimeTicks) * 100))
      : 0,
  };
}

export class Jellyfin {
  constructor(private readonly settings: JellyfinSettings) {}

  async getStatus(): Promise<JellyfinStatus> {
    try {
      const [counts, sessions] = await Promise.all([
        this.get<ItemCounts>("/Items/Counts"),
        this.get<RawSession[]>("/Sessions"),
      ]);
      return {
        online: true,
        movieCount: counts.MovieCount ?? 0,
        seriesCount: counts.SeriesCount ?? 0,
        episodeCount: counts.EpisodeCount ?? 0,
        activeSessions: sessions.map(parseSession).filter((session) => session !== null),
      };
    } catch (err) {
      return {
        online: false,
        movieCount: 0,
        seriesCount: 0,
        episodeCount: 0,
        activeSessions: [],
        error: errorMessage(err),
      };
    }
  }

  async scanLibrary(): Promise<void> {
    await this.request("/Library/Refresh", "POST");
  }

  private async get<T>(path: string): Promise<T> {
    return (await this.request(path, "GET")).json() as Promise<T>;
  }

  private async request(path: string, method: string): Promise<Response> {
    const response = await fetch(`${this.settings.url.replace(/\/+$/, "")}${path}`, {
      method,
      headers: { Authorization: `MediaBrowser Token="${this.settings.apiKey}"` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Jellyfin returned HTTP ${response.status}`);
    return response;
  }
}
