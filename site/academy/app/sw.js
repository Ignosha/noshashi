/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-1da9038156816f758b7d";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DEf1JpRF.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-QvR0dmcP.js","/academy/app/workstation/assets/AgentScene-od6RrNO2.js","/academy/app/workstation/assets/AmmScene-BmowYicl.js","/academy/app/workstation/assets/AuthScene-Bc67x-Bq.js","/academy/app/workstation/assets/AuthorityScene-DHkN5-si.js","/academy/app/workstation/assets/BookScene-JsVDcWk1.js","/academy/app/workstation/assets/ClaimsScene-D9_kKEkc.js","/academy/app/workstation/assets/ControlScene-BI2CZjOI.js","/academy/app/workstation/assets/CredentialsScene-C2Op7p0i.js","/academy/app/workstation/assets/DeskScene-BAVAChfF.js","/academy/app/workstation/assets/DomainsScene-DJy3dF5W.js","/academy/app/workstation/assets/GardenScene-DPoylrb2.js","/academy/app/workstation/assets/Gated-C6D6lOTm.js","/academy/app/workstation/assets/HistoryScene-DA9ZQs1O.js","/academy/app/workstation/assets/InvestigateIssuerButton-DmTD2bE3.js","/academy/app/workstation/assets/IssuanceScene-CQiUc-g8.js","/academy/app/workstation/assets/LearnScene-D9L0YrLq.js","/academy/app/workstation/assets/LedgerWatchScene-D855ZiaG.js","/academy/app/workstation/assets/LegalScene-DZCi3NLP.js","/academy/app/workstation/assets/MissionControlScene-D7Hn8oeS.js","/academy/app/workstation/assets/NetworkScene-BEUCmwDP.js","/academy/app/workstation/assets/NftScene-BeGq8K6g.js","/academy/app/workstation/assets/PassportScene-BiiaIhgS.js","/academy/app/workstation/assets/PlansScene-tutaPHet.js","/academy/app/workstation/assets/ProvenanceScene-g4f3ihKX.js","/academy/app/workstation/assets/RevenueScene-BlYcWu2l.js","/academy/app/workstation/assets/RiskScene-BLtXvW0G.js","/academy/app/workstation/assets/SafeShopScene-vn7UUaWz.js","/academy/app/workstation/assets/SecurityScene-B86Tu4D2.js","/academy/app/workstation/assets/SettingsScene-BG8w_6Pq.js","/academy/app/workstation/assets/SettlementScene-DEBYcgl-.js","/academy/app/workstation/assets/Signal-Cd194ZqF.js","/academy/app/workstation/assets/TrustScene-CVaWQa1n.js","/academy/app/workstation/assets/WorkstationScene-DIZUWOV8.js","/academy/app/workstation/assets/_virtual_noshx-pages-WMRl2x3R.js","/academy/app/workstation/assets/amm-fx-oy6dS.js","/academy/app/workstation/assets/authority-BKSCp9_y.js","/academy/app/workstation/assets/book-D3TZfco8.js","/academy/app/workstation/assets/claims-Dh-gYqYE.js","/academy/app/workstation/assets/control-DknNTEdb.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-BGZvdw_x.js","/academy/app/workstation/assets/deposit-B2XZdDQj.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BQGnNm0p.js","/academy/app/workstation/assets/index-BV5G9aG7.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-Dnv35Vcc.js","/academy/app/workstation/assets/investigate-CKYBPnwO.js","/academy/app/workstation/assets/issuance-xEBuSnPc.js","/academy/app/workstation/assets/ledgerWatch-XW69TWM1.js","/academy/app/workstation/assets/live-CpeT0bzh.js","/academy/app/workstation/assets/nft-C7abutsf.js","/academy/app/workstation/assets/provenance-NC4gzcE6.js","/academy/app/workstation/assets/registry-DUbNV6oA.js","/academy/app/workstation/assets/sanctions-aALABPKw.js","/academy/app/workstation/assets/settlement-CCEOuoBA.js","/academy/app/workstation/assets/surveillance-B1VMkJHK.js","/academy/app/workstation/assets/tabs-BvchL_gn.js","/academy/app/workstation/assets/threats-BWJyKpVP.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
