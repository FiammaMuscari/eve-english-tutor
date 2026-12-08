import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// An in-memory Vercel Blob with ETags, so the durable store can be tested without a network.
const blobs = new Map<string, { body: string; etag: string }>();
let version = 0;
let beforeWrite: (() => void) | null = null;

vi.mock("@vercel/blob", () => {
  class BlobPreconditionFailedError extends Error {}
  const save = (path: string, body: string) => blobs.set(path, { body, etag: `"${++version}"` });
  return {
    BlobPreconditionFailedError,
    async get(path: string) {
      const b = blobs.get(path);
      if (!b) return null;
      // like the real store: GET answers with a weak ETag (W/"…"), put's ifMatch wants the strong one
      return { statusCode: 200, stream: new Response(b.body).body, blob: { etag: `W/${b.etag}` } };
    },
    async put(path: string, body: string, opts: { ifMatch?: string; allowOverwrite?: boolean }) {
      const hook = beforeWrite;
      beforeWrite = null;
      hook?.(); // another server instance writes right now
      const current = blobs.get(path);
      if (opts.ifMatch && current?.etag !== opts.ifMatch) throw new BlobPreconditionFailedError();
      if (!opts.ifMatch && current && !opts.allowOverwrite) throw new Error("This blob already exists");
      save(path, body);
      return { pathname: path };
    },
    _save: save,
  };
});

const { BLOB_PATH, readData, updateData, usesBlob } = await import("../agent/lib/store");

beforeEach(() => {
  blobs.clear();
  vi.stubEnv("FLAMINGO_DATA_DIR", "");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
  vi.stubEnv("VERCEL", "1");
});
afterEach(() => vi.unstubAllEnvs());

describe("durable progress (Vercel Blob)", () => {
  it("is used only on Vercel with a store connected", () => {
    expect(usesBlob()).toBe(true);
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    expect(usesBlob()).toBe(false);
  });

  it("is never used on your PC, even with the token in .env.local", () => {
    vi.stubEnv("VERCEL", "");
    expect(usesBlob()).toBe(false);
    vi.stubEnv("FLAMINGO_STORAGE", "blob");
    expect(usesBlob()).toBe(true);
  });

  it("saves and reads back the progress", async () => {
    await updateData((d) => {
      d.turns = 3;
    });
    expect((await readData()).turns).toBe(3);
    expect(blobs.has(BLOB_PATH)).toBe(true);
  });

  it("never loses a write from another server instance", async () => {
    await updateData((d) => {
      d.turns = 1;
    });
    // While this instance saves, another one adds a sample: the first write must retry on top of it.
    beforeWrite = () => {
      const other = JSON.parse(blobs.get(BLOB_PATH)!.body);
      other.samples = [{ at: "", text: "from the other instance" }];
      blobs.set(BLOB_PATH, { body: JSON.stringify(other), etag: `"${++version}"` });
    };
    await updateData((d) => {
      d.turns += 1;
    });
    const data = await readData();
    expect(data.turns).toBe(2);
    expect(data.samples).toEqual([{ at: "", text: "from the other instance" }]);
  });
});
