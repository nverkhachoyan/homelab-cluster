import fs from "node:fs";

export interface BurstStore {
  load(): number | null;
  save(endsAt: number): void;
  clear(): void;
}

export class FileBurstStore implements BurstStore {
  constructor(private readonly file: string) {}

  load(): number | null {
    if (!fs.existsSync(this.file)) return null;
    try {
      const { endsAt } = JSON.parse(fs.readFileSync(this.file, "utf8")) as { endsAt?: unknown };
      if (typeof endsAt === "number" && Number.isFinite(endsAt)) return endsAt;
      throw new Error("endsAt is missing");
    } catch (err) {
      console.warn(`[burst] unreadable ${this.file}, treating the burst as overdue:`, err);
      return 0;
    }
  }

  save(endsAt: number): void {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ endsAt }));
    fs.renameSync(tmp, this.file);
  }

  clear(): void {
    fs.rmSync(this.file, { force: true });
  }
}
