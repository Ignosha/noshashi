/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-8bc91f123c5384c49050";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-C5mhSTBm.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-Bgk5qNnu.js","/academy/app/workstation/assets/AgentScene-B7DxHVyZ.js","/academy/app/workstation/assets/AmmScene-Co_WcUMl.js","/academy/app/workstation/assets/AuthScene-DeBkQnFf.js","/academy/app/workstation/assets/AuthorityScene-Bi9Beg99.js","/academy/app/workstation/assets/BookScene-D6x2pl79.js","/academy/app/workstation/assets/ClaimsScene-CyYOpsXA.js","/academy/app/workstation/assets/ControlScene-gGGkcQCK.js","/academy/app/workstation/assets/CredentialsScene-BlMsiS0H.js","/academy/app/workstation/assets/DeskScene-BLLGQNsP.js","/academy/app/workstation/assets/DomainsScene-KvCgz92M.js","/academy/app/workstation/assets/GardenScene-VMJFMaPs.js","/academy/app/workstation/assets/Gated-x6K6GT85.js","/academy/app/workstation/assets/HistoryScene-BWVpQ6Kr.js","/academy/app/workstation/assets/InvestigateIssuerButton-C62PIMts.js","/academy/app/workstation/assets/IssuanceScene-C3vb729I.js","/academy/app/workstation/assets/LearnScene-CFNpayHN.js","/academy/app/workstation/assets/LedgerWatchScene-Dxb9xq9R.js","/academy/app/workstation/assets/LegalScene-Cz-aW_Pl.js","/academy/app/workstation/assets/MissionControlScene-CGSJoX76.js","/academy/app/workstation/assets/NetworkScene-rEdlTW4W.js","/academy/app/workstation/assets/NftScene-DNhCBfNK.js","/academy/app/workstation/assets/PassportScene-C_bembPR.js","/academy/app/workstation/assets/PlansScene-BFSkzvtY.js","/academy/app/workstation/assets/ProvenanceScene-CCEiWjpa.js","/academy/app/workstation/assets/RevenueScene-B8p4NeiA.js","/academy/app/workstation/assets/RiskScene-Csv7SVG_.js","/academy/app/workstation/assets/SafeShopScene-vGxl4U6r.js","/academy/app/workstation/assets/SecurityScene-DBlbjfer.js","/academy/app/workstation/assets/SettingsScene-DsP57gau.js","/academy/app/workstation/assets/SettlementScene-BUwuK2s4.js","/academy/app/workstation/assets/Signal-WlWZ8jcg.js","/academy/app/workstation/assets/TrustScene-CQRdwzu0.js","/academy/app/workstation/assets/WorkstationScene-C9V567jb.js","/academy/app/workstation/assets/_virtual_noshx-pages-DrbN3I-E.js","/academy/app/workstation/assets/amm-CQ-Pu7Nr.js","/academy/app/workstation/assets/authority-YP4-fuD1.js","/academy/app/workstation/assets/book-DRwXteXg.js","/academy/app/workstation/assets/claims-bRFhweGf.js","/academy/app/workstation/assets/control-DnO33YKO.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DSjP_3ak.js","/academy/app/workstation/assets/deposit-BF37v5gs.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BGui_M8p.js","/academy/app/workstation/assets/index-BjxWv6MI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DIsHYxhQ.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-DGChWm43.js","/academy/app/workstation/assets/issuance-DfN7msUo.js","/academy/app/workstation/assets/ledgerWatch-DZDh5fT-.js","/academy/app/workstation/assets/live-pVKojGjP.js","/academy/app/workstation/assets/nft-2f7PCsuM.js","/academy/app/workstation/assets/provenance-C1gVV0d2.js","/academy/app/workstation/assets/registry-ZOIaBvIT.js","/academy/app/workstation/assets/sanctions-yB8tsZDQ.js","/academy/app/workstation/assets/settlement-PI-QEydW.js","/academy/app/workstation/assets/surveillance-A2m6S6PM.js","/academy/app/workstation/assets/tabs-DtKXnEp5.js","/academy/app/workstation/assets/threats-BsQf1stR.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
