/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-206eac4270e8738f9885";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-H4Vdi5z0.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-rX-65t7k.js","/academy/app/workstation/assets/AgentScene-D0SCEVAS.js","/academy/app/workstation/assets/AmmScene-BTZQCQGI.js","/academy/app/workstation/assets/AuthScene-DBNP4HlG.js","/academy/app/workstation/assets/AuthorityScene-DqR_dbT-.js","/academy/app/workstation/assets/BookScene-CGcIC4mw.js","/academy/app/workstation/assets/ClaimsScene-Cv_oroM8.js","/academy/app/workstation/assets/ControlScene-BnzFhWd9.js","/academy/app/workstation/assets/CredentialsScene-DoPICxXh.js","/academy/app/workstation/assets/DeskScene-BaxrncHc.js","/academy/app/workstation/assets/DomainsScene-Bp2zL8AP.js","/academy/app/workstation/assets/GardenScene-9EqRHy9X.js","/academy/app/workstation/assets/Gated-CXdQzB9F.js","/academy/app/workstation/assets/HistoryScene-By8IMVKA.js","/academy/app/workstation/assets/InvestigateIssuerButton-CQEM9YQI.js","/academy/app/workstation/assets/IssuanceScene-CcPzsMBU.js","/academy/app/workstation/assets/LearnScene-C-9AKZ6k.js","/academy/app/workstation/assets/LedgerWatchScene-CM6YDjn9.js","/academy/app/workstation/assets/LegalScene-BQgVeuRI.js","/academy/app/workstation/assets/MissionControlScene-rrDF6eUJ.js","/academy/app/workstation/assets/NetworkScene-McuOqtcR.js","/academy/app/workstation/assets/NftScene-DgSJTe7h.js","/academy/app/workstation/assets/PassportScene-DMf6woYh.js","/academy/app/workstation/assets/PlansScene-CYRc17He.js","/academy/app/workstation/assets/ProvenanceScene-aQxYFvJR.js","/academy/app/workstation/assets/RevenueScene-BkbR6pd1.js","/academy/app/workstation/assets/RiskScene-CaBEpxjL.js","/academy/app/workstation/assets/SafeShopScene-CbmH_7Fh.js","/academy/app/workstation/assets/SecurityScene-B2fFvuuz.js","/academy/app/workstation/assets/SettingsScene-D6ur2FMc.js","/academy/app/workstation/assets/SettlementScene-DQYPWJEi.js","/academy/app/workstation/assets/Signal-CauXa-4t.js","/academy/app/workstation/assets/TrustScene-Brbvt5Om.js","/academy/app/workstation/assets/WorkstationScene-C4zgZUXu.js","/academy/app/workstation/assets/_virtual_noshx-pages-BbD21DFR.js","/academy/app/workstation/assets/amm-DOFmSMvW.js","/academy/app/workstation/assets/authority-Cp3V7dI1.js","/academy/app/workstation/assets/book-CvTK4WID.js","/academy/app/workstation/assets/claims-z1KGBOyO.js","/academy/app/workstation/assets/control-Yy_ZRCLf.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-D6KrSojd.js","/academy/app/workstation/assets/deposit-CzzIJoOR.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-CWeb5rZs.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkFAFbF4.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-juOQB17X.js","/academy/app/workstation/assets/investigate-Czm6McBu.js","/academy/app/workstation/assets/issuance-DXP3RsSU.js","/academy/app/workstation/assets/ledgerWatch-DMkpHv_-.js","/academy/app/workstation/assets/live-CFn6cKKi.js","/academy/app/workstation/assets/nft-FrhtKpAm.js","/academy/app/workstation/assets/provenance-CL7Ojp_k.js","/academy/app/workstation/assets/registry-DXmfdbaN.js","/academy/app/workstation/assets/sanctions-DsgSGP_N.js","/academy/app/workstation/assets/settlement-DauRYD4s.js","/academy/app/workstation/assets/surveillance-CNWDsPk8.js","/academy/app/workstation/assets/tabs-CsO1O8lh.js","/academy/app/workstation/assets/threats-DQON29K4.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
