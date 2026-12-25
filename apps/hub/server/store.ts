import fs from "node:fs";
import path from "node:path";

export interface Store<T> {
  read(): T | undefined;
  write(value: T): void;
}

export function createFileStore<T>(file: string): Store<T> {
  return {
    read() {
      if (!fs.existsSync(file)) return undefined;
      try {
        return JSON.parse(fs.readFileSync(file, "utf8")) as T;
      } catch (err) {
        console.warn(`[store] failed reading ${file}:`, err);
        return undefined;
      }
    },
    write(value) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2), { mode: 0o600 });
        fs.renameSync(`${file}.tmp`, file);
      } catch (err) {
        console.error(`[store] failed saving ${file}:`, err);
      }
    },
  };
}

export function createMemoryStore<T>(value?: T): Store<T> {
  return {
    read: () => value,
    write: (next) => {
      value = next;
    },
  };
}
