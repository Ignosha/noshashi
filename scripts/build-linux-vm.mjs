import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { buildNoshashiGuest } from "./linux-guest/build-image.mjs";
const output = new URL("../site/assets/linux-vm/", import.meta.url);
const npm = new URL("../node_modules/v86/", import.meta.url);
const bios = "https://raw.githubusercontent.com/copy/v86/3d290f2/bios/";
// The default mirror has returned HTTP 403 to Vercel build workers.
const tczMirrors = [
  "https://tinycorelinux.net/11.x/x86/tcz/",
  "https://ftp.nluug.nl/os/Linux/distr/tinycorelinux/11.x/x86/tcz/",
  "https://distro.ibiblio.org/tinycorelinux/11.x/x86/tcz/",
  "https://mirrors.dotsrc.org/tinycorelinux/11.x/x86/tcz/",
];
const tcz = name => tczMirrors.map(base => new URL(name, base));
// The ISO had one source (i.copy.sh): when it was unreachable the whole site
// build failed. The official TinyCore release mirrors carry the same file.
const iso = name => ["https://i.copy.sh/", ...tczMirrors.map(base => base.replace("/tcz/", "/release/"))].map(base => new URL(name, base));
// Last resort for every asset: the copy the previous deploy already serves.
// The SHA-256 pin below still decides, so a stale or altered copy is refused.
export const DEPLOYED = "https://www.noshashi.app/assets/linux-vm/";
export const withDeployedCopy = (name, sources) => [...sources.map(String), new URL(name, DEPLOYED).href];
const downloads = [
  ["ncursesw.tcz", tcz("ncursesw.tcz"), "918117a214a30fd73f1079499876ec94e6461bfd39c122315e2032936c1538bc"],
  ["readline.tcz", tcz("readline.tcz"), "208db907dc21bf6ebce566fda5e4faca05e148a2d2e3bf2f66bdd85ad34e2d54"],
  ["sqlite3-bin.tcz", tcz("sqlite3-bin.tcz"), "68e70fe4304b0439e88fc8206d140298cd702a1ca305b5e09308d17cd37fdc64"],
  ["sqlite3.tcz", tcz("sqlite3.tcz"), "f4d11db74194ea18b68eff3920912ec4a6da4a6a5f0eff1e6233aef67d0312bd"],
  ["jq.tcz", tcz("jq.tcz"), "507fd558809ec07a85a2fd1bac24f4209ca5cd18a6c6862dbdc018f6a094d562"],
  ["oniguruma.tcz", tcz("oniguruma.tcz"), "e16757f971de9b00e593e3736f7b2a9b8f370b6d0790cdcf77b0806aafe2b9da"],
  ["tinycore.iso", iso("TinyCore-11.0.iso"), "778fc3788d9df3de72970827968b2b195aca827401db6f6f9cbdb737d4300bda"],
  ["seabios.bin", [bios + "seabios.bin"], "73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98"],
  ["vgabios.bin", [bios + "vgabios.bin"], "a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880"],
];

function integrity(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function fetchVerifiedAsset(name, sources, hash, fetchAsset = fetch) {
  const errors = [];
  for (const source of sources) {
    try {
      const response = await fetchAsset(source, { signal: AbortSignal.timeout(name.endsWith(".iso") ? 45_000 : 20_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (integrity(bytes) !== hash) throw new Error("SHA-256 mismatch");
      if (errors.length) console.warn(`[linux-vm] ${name}: ${errors.join("; ")}; recovered via ${new URL(source).host}`);
      return bytes;
    } catch (error) {
      errors.push(`${new URL(source).host}: ${error.message}`);
    }
  }
  throw new Error(`Linux VM asset ${name} could not be verified (${errors.join("; ")})`);
}

export async function buildLinuxVm() {
  await mkdir(output, { recursive: true });
  await Promise.all([
    ...["libv86.mjs", "v86.wasm", "v86-fallback.wasm"].map(name => copyFile(new URL("build/" + name, npm), new URL(name, output))),
    copyFile(new URL("LICENSE", npm), new URL("v86-LICENSE.txt", output)),
    ...downloads.map(async ([name, sources, hash]) => {
      const dest = new URL(name, output);
      const cached = await readFile(dest).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      if (cached && integrity(cached) === hash) return;
      const bytes = await fetchVerifiedAsset(name, withDeployedCopy(name, sources), hash);
      const temp = new URL(name + ".tmp", output);
      await writeFile(temp, bytes);
      await rename(temp, dest);
    }),
  ]);
  await buildNoshashiGuest(output);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildLinuxVm();
