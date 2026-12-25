import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const PLUGINS = "plugins";
const SHARED_MODULES = [path.join("server", "sdk"), path.join("web", "sdk")];

function listSources(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/node_modules|dist/.test(file))
    .map((file) => path.join(dir, file));
}

function findForbiddenImports(plugin: string): string[] {
  const root = path.join(PLUGINS, plugin);
  return listSources(root).flatMap((file) =>
    [...fs.readFileSync(file, "utf8").matchAll(/from "(\.[^"]+)"/g)]
      .map(([, target]) => path.join(path.dirname(file), target).replace(/\.js$/, ""))
      .filter((target) => !target.startsWith(root + path.sep) && !SHARED_MODULES.includes(target))
      .map((target) => `${file} imports ${target}`),
  );
}

test("plugins import only their own files and the SDK", () => {
  assert.deepEqual(fs.readdirSync(PLUGINS).flatMap(findForbiddenImports), []);
});
