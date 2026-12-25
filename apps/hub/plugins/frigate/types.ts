export interface FrigateEventSummary {
  id: string;
  type: string;
  camera: string;
  label: string;
  subLabel?: string | null;
  receivedAt: string;
  announced: boolean;
}

export interface FrigateSnapshotSummary {
  camera: string;
  label: string;
  version: number;
  receivedAt: string | null;
}

export interface FrigateActivity {
  events: FrigateEventSummary[];
  snapshots: FrigateSnapshotSummary[];
}
