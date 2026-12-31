/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-3531f98c78beead789f5";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DLorCGk6.css","/academy/app/assets/index-DgpBJi4X.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-Cvpxes0S.js","/academy/app/workstation/assets/AgentScene-WJoeCqe-.js","/academy/app/workstation/assets/AmmScene-rbjgCDP4.js","/academy/app/workstation/assets/AuthScene-Dy2bjTM-.js","/academy/app/workstation/assets/AuthorityScene-zuLAQCGv.js","/academy/app/workstation/assets/BookScene-N2rIb0NZ.js","/academy/app/workstation/assets/ClaimsScene-ZtBj1wew.js","/academy/app/workstation/assets/ControlScene-lLfszv-4.js","/academy/app/workstation/assets/CredentialsScene-6Ei2CXUd.js","/academy/app/workstation/assets/DeskScene-Czg6pb-S.js","/academy/app/workstation/assets/DomainsScene-4ANzWdCW.js","/academy/app/workstation/assets/GardenScene-JOMmgDMk.js","/academy/app/workstation/assets/Gated-CDDsu252.js","/academy/app/workstation/assets/HistoryScene-PdL7ueX2.js","/academy/app/workstation/assets/InvestigateIssuerButton-BTjh8DN2.js","/academy/app/workstation/assets/IssuanceScene-CV6z9bTp.js","/academy/app/workstation/assets/LearnScene-B5m7eLqB.js","/academy/app/workstation/assets/LedgerWatchScene-B5H_yu7o.js","/academy/app/workstation/assets/LegalScene-7rfBJF1K.js","/academy/app/workstation/assets/MissionControlScene-BIOsYV2O.js","/academy/app/workstation/assets/NetworkScene-DdLcw8Eq.js","/academy/app/workstation/assets/NftScene-D5XYM44v.js","/academy/app/workstation/assets/PassportScene-DMjdLZDd.js","/academy/app/workstation/assets/PlansScene-BDyzxcKO.js","/academy/app/workstation/assets/ProvenanceScene-DgfVY0kE.js","/academy/app/workstation/assets/RevenueScene-rSid5FOi.js","/academy/app/workstation/assets/RiskScene-Bq8ByAHm.js","/academy/app/workstation/assets/SafeShopScene-CfuuXGyF.js","/academy/app/workstation/assets/SecurityScene-DygyZNOP.js","/academy/app/workstation/assets/SettingsScene-Nt_usUgP.js","/academy/app/workstation/assets/SettlementScene-BQ08ei0d.js","/academy/app/workstation/assets/Signal-BR_c_Pcd.js","/academy/app/workstation/assets/TrustScene-D87RaxeL.js","/academy/app/workstation/assets/WorkstationScene-vgLlyXOG.js","/academy/app/workstation/assets/_virtual_noshx-pages-DrbN3I-E.js","/academy/app/workstation/assets/amm-cjkUUR0D.js","/academy/app/workstation/assets/authority-DWRSSccn.js","/academy/app/workstation/assets/book--BDUAXpP.js","/academy/app/workstation/assets/claims-JSnLwaCm.js","/academy/app/workstation/assets/control-SAQ-35fG.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-t21wWST_.js","/academy/app/workstation/assets/deposit-BwtBwCrQ.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-97wIoUG-.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-Fyx8VUXx.js","/academy/app/workstation/assets/index-GlYIvUBm.js","/academy/app/workstation/assets/index-uQMuVj2w.css","/academy/app/workstation/assets/investigate-Dj5ajSjw.js","/academy/app/workstation/assets/issuance-BckThMGI.js","/academy/app/workstation/assets/ledgerWatch-3d7bAbNm.js","/academy/app/workstation/assets/live-DofYtIMv.js","/academy/app/workstation/assets/nft-B8Bjjvpk.js","/academy/app/workstation/assets/provenance-C3idwKng.js","/academy/app/workstation/assets/registry-BEGp1jnA.js","/academy/app/workstation/assets/sanctions-D1YDamNl.js","/academy/app/workstation/assets/settlement-BCroIiOG.js","/academy/app/workstation/assets/surveillance-CVUtXJTu.js","/academy/app/workstation/assets/tabs-BUx-9Yvo.js","/academy/app/workstation/assets/threats-BY7wsG3P.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
