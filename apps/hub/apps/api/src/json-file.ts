import fs from "node:fs";
import path from "node:path";

export function readJsonFile<T>(file: string): T | undefined {
  try {
    if (!fs.existsSync(file)) return undefined;
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch (err) {
    console.warn(`[storage] failed reading ${file}:`, err);
    return undefined;
  }
}

export function writeJsonFile(file: string, value: unknown): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (err) {
    console.error(`[storage] failed saving ${file}:`, err);
  }
}
