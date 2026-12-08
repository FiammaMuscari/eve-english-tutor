import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { defineMemory } from "eve/memory";
import {
  fileMemory,
  MemoryDocumentConflictError,
  type MemoryDocumentBackend,
} from "eve/memory/file";
import { dataDir } from "../lib/store";

/**
 * Keeps the memory document on disk next to the progress data, so it works for free everywhere
 * (eve's default dev backend is in-memory only, and its Vercel default needs a Blob store).
 */
function localDiskBackend(): MemoryDocumentBackend {
  const fileFor = (key: string) =>
    path.join(dataDir(), "memory", `${key.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);

  async function load(key: string) {
    try {
      return JSON.parse(await readFile(fileFor(key), "utf8")) as { content: string; version: string };
    } catch {
      return null;
    }
  }

  return {
    async read({ key, signal }) {
      signal.throwIfAborted();
      return load(key);
    },
    async write({ key, content, expectedVersion, signal }) {
      signal.throwIfAborted();
      const current = await load(key);
      if ((current?.version ?? null) !== expectedVersion) throw new MemoryDocumentConflictError(key);
      const doc = { content, version: randomUUID() };
      await mkdir(path.dirname(fileFor(key)), { recursive: true });
      const tmp = `${fileFor(key)}.${doc.version}.tmp`;
      await writeFile(tmp, JSON.stringify(doc));
      await rename(tmp, fileFor(key));
      return doc;
    },
  };
}

export default defineMemory({
  description:
    "Remember stable facts about the learner: name, English level, goals, interests, " +
    "recurring mistakes to practice and what was talked about in past sessions.",
  // Same place as the progress data (agent/lib/store.ts): .data/ locally, /tmp on Vercel.
  // On Vercel that resets when an instance restarts; for durable memory, set up Vercel Blob
  // (`eve integration setup file-memory`) and drop the backend here.
  provider: fileMemory({ backend: localDiskBackend() }),
  // Personal tutor: one learner, so one shared memory (also reachable from schedules).
  scope: "learner",
});
