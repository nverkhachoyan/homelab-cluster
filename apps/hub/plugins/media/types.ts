export interface JellyfinSession {
  id: string;
  user: string;
  client: string;
  device: string;
  title: string;
  subtitle?: string;
  playMethod: string;
  isPaused: boolean;
  progressPercent: number;
}

export interface JellyfinStatus {
  online: boolean;
  movieCount: number;
  seriesCount: number;
  episodeCount: number;
  activeSessions: JellyfinSession[];
  error?: string;
}

export interface RealDebridStatus {
  online: boolean;
  username?: string;
  accountType?: string;
  premiumDaysLeft?: number;
  error?: string;
}

export interface MediaStatus {
  jellyfin: JellyfinStatus;
  realDebrid: RealDebridStatus | null;
}
