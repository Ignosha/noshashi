/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-986b1e8511514a895cae";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-C2ycnfiR.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DuFvLjOY.js","/academy/app/workstation/assets/AgentScene-CHamo1dy.js","/academy/app/workstation/assets/AmmScene-Dj-5xIrB.js","/academy/app/workstation/assets/AuthScene-4MsMVVu0.js","/academy/app/workstation/assets/AuthorityScene-B4an5yko.js","/academy/app/workstation/assets/BookScene-Uc_iAXO1.js","/academy/app/workstation/assets/ClaimsScene-jVsENuOS.js","/academy/app/workstation/assets/ControlScene-DnideqTy.js","/academy/app/workstation/assets/CredentialsScene-VV7P8LD3.js","/academy/app/workstation/assets/DeskScene-Cg3E87d7.js","/academy/app/workstation/assets/DomainsScene-B04gAGFL.js","/academy/app/workstation/assets/GardenScene-BTE9K_kL.js","/academy/app/workstation/assets/Gated-BayCQMGJ.js","/academy/app/workstation/assets/HistoryScene-gT4P7xJY.js","/academy/app/workstation/assets/InvestigateIssuerButton-DpKYZeYq.js","/academy/app/workstation/assets/IssuanceScene-BioupMUD.js","/academy/app/workstation/assets/LearnScene-C-sCeKBZ.js","/academy/app/workstation/assets/LedgerWatchScene-B0jEo8FH.js","/academy/app/workstation/assets/LegalScene-kle8gweW.js","/academy/app/workstation/assets/MissionControlScene-B_J_kX1l.js","/academy/app/workstation/assets/NetworkScene-nkVvdCPr.js","/academy/app/workstation/assets/NftScene-CSxwtEHR.js","/academy/app/workstation/assets/PassportScene-DLgl_xxy.js","/academy/app/workstation/assets/PlansScene-CXLnHRVq.js","/academy/app/workstation/assets/ProvenanceScene-iIZsFbZ6.js","/academy/app/workstation/assets/RevenueScene-Cprw7WTy.js","/academy/app/workstation/assets/RiskScene-H_GDdgI6.js","/academy/app/workstation/assets/SafeShopScene-DdmUCVWr.js","/academy/app/workstation/assets/SecurityScene-C1GkIJb0.js","/academy/app/workstation/assets/SettingsScene-DPoyGFY2.js","/academy/app/workstation/assets/SettlementScene-CHh5Tbs5.js","/academy/app/workstation/assets/Signal-BG7kPs4T.js","/academy/app/workstation/assets/TrustScene-D6P89XPO.js","/academy/app/workstation/assets/WorkstationScene-BGeGzCkk.js","/academy/app/workstation/assets/_virtual_noshx-pages-DrbN3I-E.js","/academy/app/workstation/assets/amm-ay_vRJQD.js","/academy/app/workstation/assets/authority-ts6CgR3F.js","/academy/app/workstation/assets/book-CfkKHAx9.js","/academy/app/workstation/assets/claims-CmFQ9dIn.js","/academy/app/workstation/assets/control-C0f5HqPG.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DYEzVHTg.js","/academy/app/workstation/assets/deposit-DpyNYFH_.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BgYi3gv4.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CEE-Vj2b.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-Cs3_YNna.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-BzjpI9AM.js","/academy/app/workstation/assets/issuance-3hy1t8dd.js","/academy/app/workstation/assets/ledgerWatch-2ASGn2Pj.js","/academy/app/workstation/assets/live-DIcBVpNL.js","/academy/app/workstation/assets/nft-R1tJ5_jq.js","/academy/app/workstation/assets/provenance-DYlLu4h_.js","/academy/app/workstation/assets/registry-Cwm5kdlD.js","/academy/app/workstation/assets/sanctions-DkliSRI6.js","/academy/app/workstation/assets/settlement-CJlja_Cs.js","/academy/app/workstation/assets/surveillance-9dY7EnPX.js","/academy/app/workstation/assets/tabs-DNc--Uva.js","/academy/app/workstation/assets/threats-D8AcEPDr.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
