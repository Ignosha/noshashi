/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-580f1e9d6879cafc0c64";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-H4Vdi5z0.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-CEwYhZkb.js","/academy/app/workstation/assets/AgentScene-BfQ1c2CV.js","/academy/app/workstation/assets/AmmScene-BZ2o8HQw.js","/academy/app/workstation/assets/AuthScene-XTUChPlQ.js","/academy/app/workstation/assets/AuthorityScene-DPY3iz0M.js","/academy/app/workstation/assets/BookScene-C8mmPbeJ.js","/academy/app/workstation/assets/ClaimsScene-D-gCWZnV.js","/academy/app/workstation/assets/ControlScene-NEk-N5wA.js","/academy/app/workstation/assets/CredentialsScene-T8fldbkX.js","/academy/app/workstation/assets/DeskScene-KCeXRg6m.js","/academy/app/workstation/assets/DomainsScene-CC6VGQVa.js","/academy/app/workstation/assets/GardenScene-CCspu6VB.js","/academy/app/workstation/assets/Gated-tnE2PVs8.js","/academy/app/workstation/assets/HistoryScene-BNzhM_kg.js","/academy/app/workstation/assets/InvestigateIssuerButton-CndhHZLQ.js","/academy/app/workstation/assets/IssuanceScene-DbeDj_kt.js","/academy/app/workstation/assets/LearnScene-D2eRIkjB.js","/academy/app/workstation/assets/LedgerWatchScene-rDvprALl.js","/academy/app/workstation/assets/LegalScene-qGcnwF2H.js","/academy/app/workstation/assets/MissionControlScene-De-rwo0E.js","/academy/app/workstation/assets/NetworkScene-CF4jROqk.js","/academy/app/workstation/assets/NftScene-BFyX04qd.js","/academy/app/workstation/assets/PassportScene-C-9lW8rq.js","/academy/app/workstation/assets/PlansScene-DpXh7SdR.js","/academy/app/workstation/assets/ProvenanceScene-_dJEC5MY.js","/academy/app/workstation/assets/RevenueScene-EDbBC46x.js","/academy/app/workstation/assets/RiskScene-DzpdtmF1.js","/academy/app/workstation/assets/SafeShopScene-Dse4Mcgb.js","/academy/app/workstation/assets/SecurityScene-CVZRUTN8.js","/academy/app/workstation/assets/SettingsScene-C_ErjVpl.js","/academy/app/workstation/assets/SettlementScene-DXbAQGvx.js","/academy/app/workstation/assets/Signal-ColRhtQs.js","/academy/app/workstation/assets/TrustScene-Bg2MwIma.js","/academy/app/workstation/assets/WorkstationScene-CJcVj6nT.js","/academy/app/workstation/assets/_virtual_noshx-pages-ywfh414V.js","/academy/app/workstation/assets/amm-CF87WG5A.js","/academy/app/workstation/assets/authority-fy8cpIQe.js","/academy/app/workstation/assets/book-C5pzxZ2P.js","/academy/app/workstation/assets/claims-Bwb9WayN.js","/academy/app/workstation/assets/control-Du6BEjxK.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DAGFCVWY.js","/academy/app/workstation/assets/deposit-DMLQLmlF.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-CnMEVDYA.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DvN-chbW.js","/academy/app/workstation/assets/index-pCFRfY7u.js","/academy/app/workstation/assets/investigate-CNte7iUN.js","/academy/app/workstation/assets/issuance-CQEX1ujl.js","/academy/app/workstation/assets/ledgerWatch-bAo44ZsS.js","/academy/app/workstation/assets/live-CvN7Vpd_.js","/academy/app/workstation/assets/nft-C-3dIs4-.js","/academy/app/workstation/assets/provenance-BVTfF8T5.js","/academy/app/workstation/assets/registry-BMoQKhC8.js","/academy/app/workstation/assets/sanctions-CBA0wY_K.js","/academy/app/workstation/assets/settlement-DuFSDX4v.js","/academy/app/workstation/assets/surveillance-Bt_G4vm_.js","/academy/app/workstation/assets/tabs-MOlUCicw.js","/academy/app/workstation/assets/threats-DdEEY8lX.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_VALIDATED_ACADEMY") self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = (await caches.keys()).filter((k) =>
        k.startsWith("noshashi-academy-"),
      );
      const previous = keys.filter((k) => k !== CACHE).at(-1);
      await Promise.all(
        keys
          .filter((k) => k !== CACHE && k !== previous)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== location.origin ||
    !url.pathname.startsWith("/academy/app/") ||
    request.headers.has("range")
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (request.mode === "navigate") {
        const shell = url.pathname.startsWith("/academy/app/workstation/")
          ? "/academy/app/workstation/index.html"
          : "/academy/app/index.html";
        return (await cache.match(shell)) || fetch(request);
      }
      const pinned = await cache.match(request);
      if (pinned) return pinned;
      try {
        return await fetch(request);
      } catch {
        return (await caches.match(request)) || Response.error();
      }
    })(),
  );
});
