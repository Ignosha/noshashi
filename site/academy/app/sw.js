/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-2fbbebf6ab6449e52599";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-JcZAbFmy.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-BlGp3lWM.js","/academy/app/workstation/assets/AgentScene-Bdgdk6Jl.js","/academy/app/workstation/assets/AmmScene-vs3B8E3Q.js","/academy/app/workstation/assets/AuthScene-CgG11xeb.js","/academy/app/workstation/assets/AuthorityScene-DSmlPHow.js","/academy/app/workstation/assets/BookScene-CHCkbh5B.js","/academy/app/workstation/assets/ClaimsScene-Dqto4cmL.js","/academy/app/workstation/assets/ControlScene-CL4_Y0-0.js","/academy/app/workstation/assets/CredentialsScene-DzoxD-5D.js","/academy/app/workstation/assets/DeskScene-1V82gcqr.js","/academy/app/workstation/assets/DomainsScene-y2s3z2Yv.js","/academy/app/workstation/assets/GardenScene-6SZQ-t5t.js","/academy/app/workstation/assets/Gated-DL9KMvr6.js","/academy/app/workstation/assets/HistoryScene-Cp2Ojhna.js","/academy/app/workstation/assets/InvestigateIssuerButton-BUbyZE5x.js","/academy/app/workstation/assets/IssuanceScene-CbzZaxZG.js","/academy/app/workstation/assets/LearnScene-B1J6otQV.js","/academy/app/workstation/assets/LedgerWatchScene-C_i3RyJr.js","/academy/app/workstation/assets/LegalScene-D_TTrLP-.js","/academy/app/workstation/assets/MissionControlScene-CXXJYva5.js","/academy/app/workstation/assets/NetworkScene-zr4P96f2.js","/academy/app/workstation/assets/NftScene-DZWjhiEH.js","/academy/app/workstation/assets/PassportScene-DQnQ8kMF.js","/academy/app/workstation/assets/PlansScene-B_nNyKS_.js","/academy/app/workstation/assets/ProvenanceScene-C8f8OoVT.js","/academy/app/workstation/assets/RevenueScene-FVDOM-0A.js","/academy/app/workstation/assets/RiskScene-91zw6nQY.js","/academy/app/workstation/assets/SafeShopScene-C9XBqoN1.js","/academy/app/workstation/assets/SecurityScene-BkZm6iME.js","/academy/app/workstation/assets/SettingsScene-CWqMIfQ7.js","/academy/app/workstation/assets/SettlementScene-gzc38O2c.js","/academy/app/workstation/assets/Signal-DGhpaLdd.js","/academy/app/workstation/assets/TrustScene-BNHK6w4L.js","/academy/app/workstation/assets/WorkstationScene-BG3rfTSf.js","/academy/app/workstation/assets/_virtual_noshx-pages-BMuM20-X.js","/academy/app/workstation/assets/amm-Bk0A-0Gp.js","/academy/app/workstation/assets/authority-CiPx02Sh.js","/academy/app/workstation/assets/book-CUnJMA8i.js","/academy/app/workstation/assets/claims-DH5nAFdt.js","/academy/app/workstation/assets/control-BLHqb7Gj.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DuHv8r-U.js","/academy/app/workstation/assets/deposit-8D4knPfi.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BaT8kt8H.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-C_mFxiPu.js","/academy/app/workstation/assets/index-Ca8s4D6X.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-CHsUJMlr.js","/academy/app/workstation/assets/issuance-CjzFEwM_.js","/academy/app/workstation/assets/ledgerWatch-DgahHg93.js","/academy/app/workstation/assets/live-OBWP5aUc.js","/academy/app/workstation/assets/nft-BCCGsF--.js","/academy/app/workstation/assets/provenance-BKTTvnGD.js","/academy/app/workstation/assets/registry-DPXn8jjE.js","/academy/app/workstation/assets/sanctions-Be3ANEcZ.js","/academy/app/workstation/assets/settlement-BHuJwAgi.js","/academy/app/workstation/assets/surveillance-Chu-72qC.js","/academy/app/workstation/assets/tabs-Cshl2Ql0.js","/academy/app/workstation/assets/threats-xgl0A-1F.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
