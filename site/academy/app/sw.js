/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-83e3ae93dea1e9c8deb3";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-H4Vdi5z0.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-CU2SA6XR.js","/academy/app/workstation/assets/AgentScene-D1w71Del.js","/academy/app/workstation/assets/AmmScene-BfDjTbol.js","/academy/app/workstation/assets/AuthScene-DF0VTt3m.js","/academy/app/workstation/assets/AuthorityScene-BUY-Dcb-.js","/academy/app/workstation/assets/BookScene-DTO547GM.js","/academy/app/workstation/assets/ClaimsScene-DpUQIjhH.js","/academy/app/workstation/assets/ControlScene-D3y8ZfLy.js","/academy/app/workstation/assets/CredentialsScene-CsQp-3UM.js","/academy/app/workstation/assets/DeskScene-BMXlpPmg.js","/academy/app/workstation/assets/DomainsScene-CByLrfHP.js","/academy/app/workstation/assets/GardenScene-CZqv7ka9.js","/academy/app/workstation/assets/Gated-Cjami1kq.js","/academy/app/workstation/assets/HistoryScene-CKG-KNke.js","/academy/app/workstation/assets/InvestigateIssuerButton-CxyyaPHL.js","/academy/app/workstation/assets/IssuanceScene-CfAaVXR0.js","/academy/app/workstation/assets/LearnScene-yDDuA_q6.js","/academy/app/workstation/assets/LedgerWatchScene-C0L3ME5O.js","/academy/app/workstation/assets/LegalScene-B-tMPUf1.js","/academy/app/workstation/assets/MissionControlScene-RK-ZEuHZ.js","/academy/app/workstation/assets/NetworkScene-DbbFOah-.js","/academy/app/workstation/assets/NftScene-MgcCbBDy.js","/academy/app/workstation/assets/PassportScene-z1Loj-k7.js","/academy/app/workstation/assets/PlansScene-DDzUdt7p.js","/academy/app/workstation/assets/ProvenanceScene-yYLwLSoe.js","/academy/app/workstation/assets/RevenueScene-BS5Ji0kT.js","/academy/app/workstation/assets/RiskScene-d_G7wgQi.js","/academy/app/workstation/assets/SafeShopScene-k_AUsEFl.js","/academy/app/workstation/assets/SecurityScene-DH3nQ3Kn.js","/academy/app/workstation/assets/SettingsScene-Bo1rvzeO.js","/academy/app/workstation/assets/SettlementScene-DkjC1_oc.js","/academy/app/workstation/assets/Signal-DqJpplP1.js","/academy/app/workstation/assets/TrustScene-BdJ1KtkM.js","/academy/app/workstation/assets/WorkstationScene-D_liZLvW.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cnd2Vdcs.js","/academy/app/workstation/assets/amm-DsqpHwRM.js","/academy/app/workstation/assets/authority-DHfllwkL.js","/academy/app/workstation/assets/book-D8e4iqno.js","/academy/app/workstation/assets/claims-DVndw1OO.js","/academy/app/workstation/assets/control-DhWjZKWO.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-CYopOXBf.js","/academy/app/workstation/assets/deposit-C1p8MNW_.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-Cm_3gMbY.js","/academy/app/workstation/assets/index-CvoTpzOe.js","/academy/app/workstation/assets/index-D6g_upnr.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-gWC9AUEQ.js","/academy/app/workstation/assets/issuance-Ccf3zTj4.js","/academy/app/workstation/assets/ledgerWatch-wV_pdKQ3.js","/academy/app/workstation/assets/live-CV2yQjKr.js","/academy/app/workstation/assets/nft-Bd88Qy6V.js","/academy/app/workstation/assets/provenance-DQPjHCn_.js","/academy/app/workstation/assets/registry-B3fIkRz1.js","/academy/app/workstation/assets/sanctions-W63VeFir.js","/academy/app/workstation/assets/settlement-BGAPxf2D.js","/academy/app/workstation/assets/surveillance-BoX0RV0S.js","/academy/app/workstation/assets/tabs-C31AsVrn.js","/academy/app/workstation/assets/threats-87qkvv2w.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
