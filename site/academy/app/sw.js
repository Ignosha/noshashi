/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-8068f998c21acf149081";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-JcZAbFmy.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-l2iKDFaj.js","/academy/app/workstation/assets/AgentScene-BFsIRPGc.js","/academy/app/workstation/assets/AmmScene-C1nHpwTv.js","/academy/app/workstation/assets/AuthScene-Cu-2bc3f.js","/academy/app/workstation/assets/AuthorityScene-CrZ4Axb-.js","/academy/app/workstation/assets/BookScene-DaNp8jv5.js","/academy/app/workstation/assets/ClaimsScene-D0tvJTSi.js","/academy/app/workstation/assets/ControlScene-jX0DmAfx.js","/academy/app/workstation/assets/CredentialsScene-CqJEq0LU.js","/academy/app/workstation/assets/DeskScene-B3fUvkYT.js","/academy/app/workstation/assets/DomainsScene-D-q0uYFb.js","/academy/app/workstation/assets/GardenScene-CthMJ9EI.js","/academy/app/workstation/assets/Gated-DFpZAaZQ.js","/academy/app/workstation/assets/HistoryScene-BDo_W3vn.js","/academy/app/workstation/assets/InvestigateIssuerButton-C4Xi_dbR.js","/academy/app/workstation/assets/IssuanceScene-B067Ywka.js","/academy/app/workstation/assets/LearnScene-B6m6jzTo.js","/academy/app/workstation/assets/LedgerWatchScene-BnpEUVXx.js","/academy/app/workstation/assets/LegalScene-CGg7Qmk2.js","/academy/app/workstation/assets/MissionControlScene-BVVilg5a.js","/academy/app/workstation/assets/NetworkScene-BWRMveOd.js","/academy/app/workstation/assets/NftScene-CsIefX2V.js","/academy/app/workstation/assets/PassportScene-D3PpdfRy.js","/academy/app/workstation/assets/PlansScene-C4yeyJCQ.js","/academy/app/workstation/assets/ProvenanceScene-DhrlHOlx.js","/academy/app/workstation/assets/RevenueScene-D3GQjT0g.js","/academy/app/workstation/assets/RiskScene-D5M3EjId.js","/academy/app/workstation/assets/SafeShopScene-DWAjKtLU.js","/academy/app/workstation/assets/SecurityScene-CRsgkqzO.js","/academy/app/workstation/assets/SettingsScene-BwpMqR7Z.js","/academy/app/workstation/assets/SettlementScene-Dfl8Li7B.js","/academy/app/workstation/assets/Signal-DN5loQJt.js","/academy/app/workstation/assets/TrustScene-CjLk4W2K.js","/academy/app/workstation/assets/WorkstationScene-Df2UNETn.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-uvloe5zN.js","/academy/app/workstation/assets/authority-D4euNpa3.js","/academy/app/workstation/assets/book-aCqdeaV0.js","/academy/app/workstation/assets/claims-BD7JcdbP.js","/academy/app/workstation/assets/control-CuWqBv0-.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-CgdxDXKG.js","/academy/app/workstation/assets/deposit-DZ8aB_Ls.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BQ3pSExc.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-Dfu7qlng.js","/academy/app/workstation/assets/index-FnWDpuGk.js","/academy/app/workstation/assets/investigate-CQLXXdSa.js","/academy/app/workstation/assets/issuance-AhgZiDCJ.js","/academy/app/workstation/assets/ledgerWatch-HSyy_AR9.js","/academy/app/workstation/assets/live-Djb2lQEA.js","/academy/app/workstation/assets/nft-Cn-mSzFZ.js","/academy/app/workstation/assets/provenance-CLCLIqNM.js","/academy/app/workstation/assets/registry-DalIgYmf.js","/academy/app/workstation/assets/sanctions-DQjuXQ9-.js","/academy/app/workstation/assets/settlement-Krud1Cc7.js","/academy/app/workstation/assets/surveillance-YVITaAhA.js","/academy/app/workstation/assets/tabs-PDEecMEQ.js","/academy/app/workstation/assets/threats-Dv2vD8AD.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
