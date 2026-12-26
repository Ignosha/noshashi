/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-f646e669aa0f465dfcdb";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-BMYQgib3.css","/academy/app/assets/index-CgW0kii6.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DMPRbO8o.js","/academy/app/workstation/assets/AgentScene-C5X_dd0i.js","/academy/app/workstation/assets/AmmScene-DfZbMrvz.js","/academy/app/workstation/assets/AuthScene-CC9rSVD0.js","/academy/app/workstation/assets/AuthorityScene-D1ikkXwD.js","/academy/app/workstation/assets/BookScene-DBPIxBq9.js","/academy/app/workstation/assets/ClaimsScene-DAlinFof.js","/academy/app/workstation/assets/ControlScene-B2odblnY.js","/academy/app/workstation/assets/CredentialsScene-DPA8JBhq.js","/academy/app/workstation/assets/DeskScene-P_R6nP0W.js","/academy/app/workstation/assets/DomainsScene-BY0VDhHb.js","/academy/app/workstation/assets/GardenScene-BzWYI4Ua.js","/academy/app/workstation/assets/Gated-DmDJcmUr.js","/academy/app/workstation/assets/HistoryScene-C5aLjmV5.js","/academy/app/workstation/assets/InvestigateIssuerButton-B6Q2KUcr.js","/academy/app/workstation/assets/IssuanceScene-Cd21HSdU.js","/academy/app/workstation/assets/LearnScene-SA0tGIh5.js","/academy/app/workstation/assets/LedgerWatchScene-BMBjNyCP.js","/academy/app/workstation/assets/LegalScene-CdnACOh6.js","/academy/app/workstation/assets/MissionControlScene-Djti4MVw.js","/academy/app/workstation/assets/NetworkScene-CcHlSxV8.js","/academy/app/workstation/assets/NftScene-9eAxfY3e.js","/academy/app/workstation/assets/PassportScene-BINfB_GF.js","/academy/app/workstation/assets/PlansScene-Bjrj-fom.js","/academy/app/workstation/assets/ProvenanceScene-avEpjaTq.js","/academy/app/workstation/assets/RevenueScene-C814dI-9.js","/academy/app/workstation/assets/RiskScene-Bppd3yoE.js","/academy/app/workstation/assets/SafeShopScene-BOq_HC8M.js","/academy/app/workstation/assets/SecurityScene-CtbaWxDH.js","/academy/app/workstation/assets/SettingsScene-DMY2Pxn8.js","/academy/app/workstation/assets/SettlementScene-CmEG0SV-.js","/academy/app/workstation/assets/Signal-BDv87L_k.js","/academy/app/workstation/assets/TrustScene-BiRPtwt-.js","/academy/app/workstation/assets/WorkstationScene-B06W7OY_.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-CYUxMizf.js","/academy/app/workstation/assets/authority-CyqIs_8Z.js","/academy/app/workstation/assets/book-xrO9BCme.js","/academy/app/workstation/assets/claims-BXN4adSv.js","/academy/app/workstation/assets/control-DfZ2Okq0.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-BbsDRxcu.js","/academy/app/workstation/assets/deposit-C4GUeoD7.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-B-D-rbca.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CnP3091h.js","/academy/app/workstation/assets/index-DEwGTzlN.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-XmjBf7hD.js","/academy/app/workstation/assets/investigate-B2pOtHzE.js","/academy/app/workstation/assets/issuance-B3cJUUIw.js","/academy/app/workstation/assets/ledgerWatch-DRDrgmPP.js","/academy/app/workstation/assets/live-Bua3QHeS.js","/academy/app/workstation/assets/nft-0Q8So1jw.js","/academy/app/workstation/assets/provenance-CgVykVNq.js","/academy/app/workstation/assets/registry-oqN4vV6b.js","/academy/app/workstation/assets/sanctions-DICDGMgj.js","/academy/app/workstation/assets/settlement-BpjF82-N.js","/academy/app/workstation/assets/surveillance-Ci1_VkIq.js","/academy/app/workstation/assets/tabs-ByPGykTT.js","/academy/app/workstation/assets/threats-gxCwkJfc.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
