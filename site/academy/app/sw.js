/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-56311bee03354ee95bd6";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-C24wXhbT.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-BFQVAYu1.js","/academy/app/workstation/assets/AgentScene-dOfGOJyV.js","/academy/app/workstation/assets/AmmScene-DA8Q83LN.js","/academy/app/workstation/assets/AuthScene-qemG9qjc.js","/academy/app/workstation/assets/AuthorityScene-DGlcGGdj.js","/academy/app/workstation/assets/BookScene-Ci0Tgn0J.js","/academy/app/workstation/assets/ClaimsScene-C7aWUErF.js","/academy/app/workstation/assets/ControlScene-jEX-a7XY.js","/academy/app/workstation/assets/CredentialsScene-DsVUwEtG.js","/academy/app/workstation/assets/DeskScene-CHoWOMY2.js","/academy/app/workstation/assets/DomainsScene-BWWPhtLb.js","/academy/app/workstation/assets/GardenScene-BR27378m.js","/academy/app/workstation/assets/Gated-D3zwYpTH.js","/academy/app/workstation/assets/HistoryScene-ClHIYsim.js","/academy/app/workstation/assets/InvestigateIssuerButton-DE9q-a9v.js","/academy/app/workstation/assets/IssuanceScene-aKN1xEpO.js","/academy/app/workstation/assets/LearnScene-q5xM0gbK.js","/academy/app/workstation/assets/LedgerWatchScene-DdMIP6v1.js","/academy/app/workstation/assets/LegalScene-y3mZOwVm.js","/academy/app/workstation/assets/MissionControlScene-D12arltB.js","/academy/app/workstation/assets/NetworkScene-H8cfDtcU.js","/academy/app/workstation/assets/NftScene-BxHhiXDv.js","/academy/app/workstation/assets/PassportScene-DeP1DfA3.js","/academy/app/workstation/assets/PlansScene-CkAoYe27.js","/academy/app/workstation/assets/ProvenanceScene-CRr7Bm5z.js","/academy/app/workstation/assets/RevenueScene-C1JmPOta.js","/academy/app/workstation/assets/RiskScene-B577-jfY.js","/academy/app/workstation/assets/SafeShopScene-BZGGcVzm.js","/academy/app/workstation/assets/SecurityScene-BJTbVEKO.js","/academy/app/workstation/assets/SettingsScene-CuvGVk6_.js","/academy/app/workstation/assets/SettlementScene-DboJ5qaz.js","/academy/app/workstation/assets/Signal-BjOiFi5q.js","/academy/app/workstation/assets/TrustScene-JB3XxNnq.js","/academy/app/workstation/assets/WorkstationScene-CrkQO_P6.js","/academy/app/workstation/assets/_virtual_noshx-pages-D7P5pe4E.js","/academy/app/workstation/assets/amm-C4nyhsX9.js","/academy/app/workstation/assets/authority-BgbUtEGY.js","/academy/app/workstation/assets/book-DMKe_LVz.js","/academy/app/workstation/assets/claims-Dwmr9Cjn.js","/academy/app/workstation/assets/control-BBS0H4Vs.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-Bw8c-UhS.js","/academy/app/workstation/assets/deposit-qJY3CV3b.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BGuedEft.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DBXZ2o5Z.js","/academy/app/workstation/assets/index-DEYXXMbM.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-nZx94zky.js","/academy/app/workstation/assets/issuance-Dp0NuKdX.js","/academy/app/workstation/assets/ledgerWatch-DVkO50dy.js","/academy/app/workstation/assets/live-BSwuy-E_.js","/academy/app/workstation/assets/nft-DeN9dXYQ.js","/academy/app/workstation/assets/provenance-Cj16_bWb.js","/academy/app/workstation/assets/registry-BEZ5iVz0.js","/academy/app/workstation/assets/sanctions-CjyrKM_6.js","/academy/app/workstation/assets/settlement-B9sCpD61.js","/academy/app/workstation/assets/surveillance-BFjV4DNd.js","/academy/app/workstation/assets/tabs-CmW1koqc.js","/academy/app/workstation/assets/threats-y3k4Slcq.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
