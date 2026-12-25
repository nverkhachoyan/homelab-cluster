export interface VmBackup {
  id: string;
  name: string;
  count: number;
  latestAt: string;
  stale: boolean;
  failedVerification: boolean;
}

export interface BackupStatus {
  online: boolean;
  error?: string;
  vms: VmBackup[];
  usedBytes: number | null;
  totalBytes: number | null;
}
