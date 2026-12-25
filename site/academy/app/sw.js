/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-b5f25d7dcbe9e5c0b5a1";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DEf1JpRF.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DwKWMUBz.js","/academy/app/workstation/assets/AgentScene-BV5KuUuF.js","/academy/app/workstation/assets/AmmScene-DQ4OQtWh.js","/academy/app/workstation/assets/AuthScene-BxATakWt.js","/academy/app/workstation/assets/AuthorityScene-5iNtNgO6.js","/academy/app/workstation/assets/BookScene-B3Fmj21j.js","/academy/app/workstation/assets/ClaimsScene-1dJCFs5x.js","/academy/app/workstation/assets/ControlScene-V1ffVT7U.js","/academy/app/workstation/assets/CredentialsScene-CBMwvf-t.js","/academy/app/workstation/assets/DeskScene-b33OuOdc.js","/academy/app/workstation/assets/DomainsScene-DJDDWyye.js","/academy/app/workstation/assets/GardenScene-DfSIUV08.js","/academy/app/workstation/assets/Gated-CITl2avl.js","/academy/app/workstation/assets/HistoryScene-rokUUTya.js","/academy/app/workstation/assets/InvestigateIssuerButton-Btw-GGf6.js","/academy/app/workstation/assets/IssuanceScene-C-Hk2yqB.js","/academy/app/workstation/assets/LearnScene-B4IHt6jv.js","/academy/app/workstation/assets/LedgerWatchScene-BtHMGLiF.js","/academy/app/workstation/assets/LegalScene-DymgYw29.js","/academy/app/workstation/assets/MissionControlScene-C7mz3Y_8.js","/academy/app/workstation/assets/NetworkScene-CtcgvabS.js","/academy/app/workstation/assets/NftScene-BUaIiCrf.js","/academy/app/workstation/assets/PassportScene-DgZlOwiC.js","/academy/app/workstation/assets/PlansScene-DLJOEnzL.js","/academy/app/workstation/assets/ProvenanceScene-EvDJCpGz.js","/academy/app/workstation/assets/RevenueScene-BsKoU0zJ.js","/academy/app/workstation/assets/RiskScene-RPj9aNMb.js","/academy/app/workstation/assets/SafeShopScene-D_cE6hJn.js","/academy/app/workstation/assets/SecurityScene-Cjf1P04W.js","/academy/app/workstation/assets/SettingsScene-6k04HVgS.js","/academy/app/workstation/assets/SettlementScene-BVL3wSUS.js","/academy/app/workstation/assets/Signal-qh1mKNS4.js","/academy/app/workstation/assets/TrustScene-rLRqZZiN.js","/academy/app/workstation/assets/WorkstationScene-CNQY3WyM.js","/academy/app/workstation/assets/_virtual_noshx-pages-ywfh414V.js","/academy/app/workstation/assets/amm-CzIe7lXu.js","/academy/app/workstation/assets/authority-BIB_DSmz.js","/academy/app/workstation/assets/book-kkiw9HYB.js","/academy/app/workstation/assets/claims-QtANkdLU.js","/academy/app/workstation/assets/control-mFWJwcHu.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-2G7eC4io.js","/academy/app/workstation/assets/deposit-BGOKPDfv.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-B7PgfsP7.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DLnYK__R.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DpE93RxK.js","/academy/app/workstation/assets/investigate-BxL8WZ2c.js","/academy/app/workstation/assets/issuance-BDc7rQlG.js","/academy/app/workstation/assets/ledgerWatch-CKRy2moF.js","/academy/app/workstation/assets/live-C3gCuSLB.js","/academy/app/workstation/assets/nft-GTDBdsLk.js","/academy/app/workstation/assets/provenance-C_M_XwrU.js","/academy/app/workstation/assets/registry-BYjPDZ16.js","/academy/app/workstation/assets/sanctions-B0kw-Dkq.js","/academy/app/workstation/assets/settlement-DnFMNEVO.js","/academy/app/workstation/assets/surveillance-Di0Hbt0B.js","/academy/app/workstation/assets/tabs-rQF4xYT3.js","/academy/app/workstation/assets/threats-CeRjPOas.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
