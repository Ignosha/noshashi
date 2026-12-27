import { strict as assert } from "node:assert";
import { webkit } from "playwright";
import { createServer } from "vite";
import { controlArchiveFixture } from "./fixtures/control-archive.mjs";

const route = "/__control_archive_smoke";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  plugins: [{
    name: "control-archive-smoke",
    resolveId(id) {
      if (id === "virtual:control-archive-smoke") return "\0" + id;
    },
    load(id) {
      if (id !== "\0virtual:control-archive-smoke") return;
      return `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { ControlArchiveReview } from "/src/components/scenes/ControlArchiveReview.tsx";
        createRoot(document.querySelector("#root")).render(React.createElement(ControlArchiveReview));
      `;
    },
    configureServer(vite) {
      vite.middlewares.use(route, (_request, response, next) => {
        const html = '<!doctype html><title>Archive verification test</title><div id="root"></div>' +
          '<script type="module" src="/@id/__x00__virtual:control-archive-smoke"></script>';
        vite.transformIndexHtml(route, html).then((body) => {
          response.setHeader("Content-Type", "text/html");
          response.end(body);
        }, next);
      });
    },
  }],
});

let browser;
try {
  await server.listen();
  browser = await webkit.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  const { archive, keys } = controlArchiveFixture();
  await page.goto(new URL(route, server.resolvedUrls.local[0]).href);
  await page.getByText("Verify an XRPL control archive", { exact: true }).click();
  const input = page.getByLabel("Evidence archive");
  const setArchive = (data) => input.setInputFiles({
    name: "archive.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)),
  });
  await page.getByLabel("Trusted Ed25519 public key").setInputFiles({
    name: "trusted.pem", mimeType: "application/x-pem-file",
    buffer: Buffer.from(keys.publicKey.export({ type: "spki", format: "pem" })),
  });
  const status = page.getByRole("status");
  const verify = page.getByRole("button", { name: "Verify archive" });
  await setArchive(archive);
  await verify.click();
  await status.getByText("Archive signatures verified against the supplied key", { exact: true }).waitFor();
  assert.match(await status.innerText(), /Ledger 123/);
  assert.match(await status.innerText(), /Trust line authorized by issuer\s+Yes/);
  assert.match(await status.innerText(), /Issuer can claw back tokens\s+Not recorded/);
  assert.ok((await status.innerText()).includes(archive.controlAttestation.keyId));

  // Change an internally consistent signed observation so the signature is
  // the reason verification fails, even when the archive still parses.
  const controls = structuredClone(archive.controls);
  controls.issuerGlobalFreeze = true;
  controls.evidence.issuer.globalFreeze = true;
  await setArchive({ ...archive, controls });
  assert.equal((await status.innerText()).trim(), "");
  await verify.click();
  await status.getByText(/Archive unverified/).waitFor();
  console.log("Ledger Desk WebKit smoke passed: signed archive accepted, altered evidence rejected.");
} finally {
  await browser?.close();
  await server.close();
}
