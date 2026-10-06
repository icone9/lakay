import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";
import type { Storage } from "./storage";

/** Node-only. Kept out of storage.ts so the Worker bundle never sees node:fs. */
export function fsStorage(root: string): Storage {
  const pathFor = (key: string) => {
    const path = normalize(join(root, key));
    if (!path.startsWith(normalize(root))) throw new Error("Invalid key");
    return path;
  };
  return {
    async put(key, body) {
      const path = pathFor(key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, new Uint8Array(body));
    },
    async get(key) {
      try {
        const data = await readFile(pathFor(key));
        return {
          body: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
          contentType: "image/jpeg",
        };
      } catch {
        return null;
      }
    },
  };
}
