import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { fetchVerifiedAsset } from "../scripts/build-linux-vm.mjs";

const bytes = Buffer.from("pinned package bytes");
const hash = createHash("sha256").update(bytes).digest("hex");
const sources = ["https://primary.example/asset.tcz", "https://mirror.example/asset.tcz"];

describe("Linux VM build asset downloads", () => {
  it("uses the first source when the bytes verify", async () => {
    const fetchAsset = vi.fn().mockResolvedValueOnce(new Response(bytes));
    await expect(fetchVerifiedAsset("asset.tcz", sources, hash, fetchAsset)).resolves.toEqual(bytes);
    expect(fetchAsset).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["HTTP 403", () => new Response(null, { status: 403 })],
    ["a bad checksum", () => new Response("different bytes")],
    ["a network error", () => { throw new Error("connection reset"); }],
  ])("recovers from %s using only verified mirror bytes", async (_case, primary) => {
    const fetchAsset = vi.fn().mockImplementationOnce(primary).mockResolvedValueOnce(new Response(bytes));
    await expect(fetchVerifiedAsset("asset.tcz", sources, hash, fetchAsset)).resolves.toEqual(bytes);
    expect(fetchAsset.mock.calls.map(([url]) => url)).toEqual(sources);
  });

  it("fails closed and names each source when none supplies the pinned bytes", async () => {
    const fetchAsset = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response("different bytes"));
    await expect(fetchVerifiedAsset("asset.tcz", sources, hash, fetchAsset))
      .rejects.toThrow(/asset\.tcz.*primary\.example: HTTP 403.*mirror\.example: SHA-256 mismatch/);
  });
});
