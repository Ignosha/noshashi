/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-40e4c9c74a4c1146db00";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DLorCGk6.css","/academy/app/assets/index-do0Wdm9O.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DKvJI87x.js","/academy/app/workstation/assets/AgentScene-ERtzuIdX.js","/academy/app/workstation/assets/AmmScene-C6f8fFb4.js","/academy/app/workstation/assets/AuthScene-CqH2LHxT.js","/academy/app/workstation/assets/AuthorityScene-_JkZcBjP.js","/academy/app/workstation/assets/BookScene-BQMYFQQQ.js","/academy/app/workstation/assets/ClaimsScene-Cw8LlEKC.js","/academy/app/workstation/assets/ControlScene-7npa4F3s.js","/academy/app/workstation/assets/CredentialsScene-NC3QMsFm.js","/academy/app/workstation/assets/DeskScene-BlsGkc2m.js","/academy/app/workstation/assets/DomainsScene-YPPabxO5.js","/academy/app/workstation/assets/GardenScene-DYxXA4hq.js","/academy/app/workstation/assets/Gated-DxFFPDai.js","/academy/app/workstation/assets/HistoryScene-QJc-G8i4.js","/academy/app/workstation/assets/InvestigateIssuerButton-CKgO6bB1.js","/academy/app/workstation/assets/IssuanceScene-DUUKOgIH.js","/academy/app/workstation/assets/LearnScene-B4Ak8s2i.js","/academy/app/workstation/assets/LedgerWatchScene-DWtAhsOo.js","/academy/app/workstation/assets/LegalScene-BIOj3kqL.js","/academy/app/workstation/assets/MissionControlScene-BdoGT51S.js","/academy/app/workstation/assets/NetworkScene-D-zey6Jp.js","/academy/app/workstation/assets/NftScene-WUyzhNGl.js","/academy/app/workstation/assets/PassportScene-BZ421XP3.js","/academy/app/workstation/assets/PlansScene-BpGy1xKa.js","/academy/app/workstation/assets/ProvenanceScene-095K9IR6.js","/academy/app/workstation/assets/RevenueScene-BwDrUtj1.js","/academy/app/workstation/assets/RiskScene-C2IMsNs1.js","/academy/app/workstation/assets/SafeShopScene-AEHgY8To.js","/academy/app/workstation/assets/SecurityScene-DhM4wgFS.js","/academy/app/workstation/assets/SettingsScene-D0xJmqvh.js","/academy/app/workstation/assets/SettlementScene-Bv452Zsd.js","/academy/app/workstation/assets/Signal-eEnZVmKs.js","/academy/app/workstation/assets/TrustScene-BaNAIjKh.js","/academy/app/workstation/assets/WorkstationScene-BAGfP5yK.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-CwqTiBMH.js","/academy/app/workstation/assets/authority-Db6-6TCI.js","/academy/app/workstation/assets/book-DaRJdrSg.js","/academy/app/workstation/assets/claims-COMAV379.js","/academy/app/workstation/assets/control-QnwiIAhQ.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-Cj6Ovp8S.js","/academy/app/workstation/assets/deposit-CkaB8plT.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-3h3Hq1Iw.js","/academy/app/workstation/assets/index-BORTx2Qj.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-E03nV3tO.js","/academy/app/workstation/assets/index-uQMuVj2w.css","/academy/app/workstation/assets/investigate-B9FQ31ct.js","/academy/app/workstation/assets/issuance-D_lEN1zL.js","/academy/app/workstation/assets/ledgerWatch-D_OEzasy.js","/academy/app/workstation/assets/live-C-CRkQlp.js","/academy/app/workstation/assets/nft-C3jGC6eC.js","/academy/app/workstation/assets/provenance-23Kq6xnH.js","/academy/app/workstation/assets/registry-BcLww7lt.js","/academy/app/workstation/assets/sanctions-yiB0-BAc.js","/academy/app/workstation/assets/settlement-Cd87U_5b.js","/academy/app/workstation/assets/surveillance-BQnAwojs.js","/academy/app/workstation/assets/tabs-CFCpoNc-.js","/academy/app/workstation/assets/threats-QSR16mRd.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
