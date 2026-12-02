import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { buildNoshashiGuest } from "./linux-guest/build-image.mjs";
const output = new URL("../site/assets/linux-vm/", import.meta.url);
const npm = new URL("../node_modules/v86/", import.meta.url);
const bios = "https://raw.githubusercontent.com/copy/v86/3d290f2/bios/";
const downloads = [
  ["tinycore.iso", "https://i.copy.sh/TinyCore-11.0.iso", "778fc3788d9df3de72970827968b2b195aca827401db6f6f9cbdb737d4300bda"],
  ["seabios.bin", bios + "seabios.bin", "73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98"],
  ["vgabios.bin", bios + "vgabios.bin", "a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880"],
];

function integrity(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function buildLinuxVm() {
  await mkdir(output, { recursive: true });
  await Promise.all([
    ...["libv86.mjs", "v86.wasm", "v86-fallback.wasm"].map(name => copyFile(new URL("build/" + name, npm), new URL(name, output))),
    copyFile(new URL("LICENSE", npm), new URL("v86-LICENSE.txt", output)),
    ...downloads.map(async ([name, url, hash]) => {
      const dest = new URL(name, output);
      const cached = await readFile(dest).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      if (cached && integrity(cached) === hash) return;
      const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!response.ok) throw new Error(`Linux VM asset ${name}: HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (integrity(bytes) !== hash) throw new Error(`Linux VM asset ${name}: integrity check failed`);
      const temp = new URL(name + ".tmp", output);
      await writeFile(temp, bytes);
      await rename(temp, dest);
    }),
  ]);
  await buildNoshashiGuest(output);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildLinuxVm();
