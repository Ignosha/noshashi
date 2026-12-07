/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-b5be361da783d8ef0060";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-JcZAbFmy.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-C-7652M7.js","/academy/app/workstation/assets/AgentScene-DUHVwQ2Q.js","/academy/app/workstation/assets/AmmScene-BXwjcElv.js","/academy/app/workstation/assets/AuthScene-AgWA4f4V.js","/academy/app/workstation/assets/AuthorityScene-Cu23ieFJ.js","/academy/app/workstation/assets/BookScene-Cy0wuL0J.js","/academy/app/workstation/assets/ClaimsScene-ngkEHeVY.js","/academy/app/workstation/assets/ControlScene-Dfd5Bu8r.js","/academy/app/workstation/assets/CredentialsScene-D2zSjuG4.js","/academy/app/workstation/assets/DeskScene-627zTQxJ.js","/academy/app/workstation/assets/DomainsScene-DAftAfez.js","/academy/app/workstation/assets/GardenScene-DXXHTySx.js","/academy/app/workstation/assets/Gated-Dg1VFf-_.js","/academy/app/workstation/assets/HistoryScene-B2FMHn74.js","/academy/app/workstation/assets/InvestigateIssuerButton-BHk_3Hyq.js","/academy/app/workstation/assets/IssuanceScene-BNea0RXR.js","/academy/app/workstation/assets/LearnScene-B1mUwqaU.js","/academy/app/workstation/assets/LedgerWatchScene-BTC-m5RD.js","/academy/app/workstation/assets/LegalScene-Cd6jew4t.js","/academy/app/workstation/assets/MissionControlScene-D3iIhq79.js","/academy/app/workstation/assets/NetworkScene-CcQL0sGC.js","/academy/app/workstation/assets/NftScene-DaCqcaef.js","/academy/app/workstation/assets/PassportScene-B-oJGMIs.js","/academy/app/workstation/assets/PlansScene-D8vSg933.js","/academy/app/workstation/assets/ProvenanceScene-Bl4gTLoL.js","/academy/app/workstation/assets/RevenueScene-tW72qIdj.js","/academy/app/workstation/assets/RiskScene-DzEJ5tqw.js","/academy/app/workstation/assets/SafeShopScene-jyVF-yZ2.js","/academy/app/workstation/assets/SecurityScene-BKsqqNwn.js","/academy/app/workstation/assets/SettingsScene-DUviVWWH.js","/academy/app/workstation/assets/SettlementScene-DNHCcLBB.js","/academy/app/workstation/assets/Signal-B5-74Cnt.js","/academy/app/workstation/assets/TrustScene-BH20SNN7.js","/academy/app/workstation/assets/WorkstationScene-EqhADh81.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-D5wPPUDw.js","/academy/app/workstation/assets/authority-C48TxjmP.js","/academy/app/workstation/assets/book-8xGJ3KMX.js","/academy/app/workstation/assets/claims-DEvSPtok.js","/academy/app/workstation/assets/control-BQuAwOFR.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-AjWFPRU8.js","/academy/app/workstation/assets/deposit-DphtUyaW.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index--3ywMiDl.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-b-2222AE.js","/academy/app/workstation/assets/index-rvopc4XD.js","/academy/app/workstation/assets/investigate-DZquV79O.js","/academy/app/workstation/assets/issuance-f39hRTUu.js","/academy/app/workstation/assets/ledgerWatch-CTWQc8eU.js","/academy/app/workstation/assets/live-CY4lgBM5.js","/academy/app/workstation/assets/nft-Ba6f4KZI.js","/academy/app/workstation/assets/provenance-Bg2d8Vhn.js","/academy/app/workstation/assets/registry-C65BBQZQ.js","/academy/app/workstation/assets/sanctions-BcD5dXND.js","/academy/app/workstation/assets/settlement-6MKdFEP_.js","/academy/app/workstation/assets/surveillance-B_qFx_Zu.js","/academy/app/workstation/assets/tabs-Ckglwfdw.js","/academy/app/workstation/assets/threats-D5sm-wEq.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
