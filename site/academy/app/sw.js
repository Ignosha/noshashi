/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-105b34fb953c7b1a0aa2";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DEf1JpRF.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-BVNae8fF.js","/academy/app/workstation/assets/AgentScene-bDCQPFYA.js","/academy/app/workstation/assets/AmmScene-xk02_yKW.js","/academy/app/workstation/assets/AuthScene-adKlFWOf.js","/academy/app/workstation/assets/AuthorityScene-BuZqqZi4.js","/academy/app/workstation/assets/BookScene-Cci4TrEc.js","/academy/app/workstation/assets/ClaimsScene-BhHjxjdw.js","/academy/app/workstation/assets/ControlScene-DAQSwiTw.js","/academy/app/workstation/assets/CredentialsScene-CnB_dnD_.js","/academy/app/workstation/assets/DeskScene-D9HQGFNS.js","/academy/app/workstation/assets/DomainsScene-Ccn2yLY2.js","/academy/app/workstation/assets/GardenScene-BGnw6q34.js","/academy/app/workstation/assets/Gated-C9pZf1nI.js","/academy/app/workstation/assets/HistoryScene-ngwZTtmX.js","/academy/app/workstation/assets/InvestigateIssuerButton-Del8_-B2.js","/academy/app/workstation/assets/IssuanceScene-B-FDTC5b.js","/academy/app/workstation/assets/LearnScene-Dagtv-is.js","/academy/app/workstation/assets/LedgerWatchScene-DRf5AGfo.js","/academy/app/workstation/assets/LegalScene-BEPp6unr.js","/academy/app/workstation/assets/MissionControlScene-CC5-j1WZ.js","/academy/app/workstation/assets/NetworkScene-DMpa1rES.js","/academy/app/workstation/assets/NftScene-BF6wr_Hq.js","/academy/app/workstation/assets/PassportScene-DTzy-X4K.js","/academy/app/workstation/assets/PlansScene-C5IVxea8.js","/academy/app/workstation/assets/ProvenanceScene-D1mGahwm.js","/academy/app/workstation/assets/RevenueScene-CuyvLuZg.js","/academy/app/workstation/assets/RiskScene-D4ghfJ-2.js","/academy/app/workstation/assets/SafeShopScene-BD-Y9BlG.js","/academy/app/workstation/assets/SecurityScene-CSZ_WfKQ.js","/academy/app/workstation/assets/SettingsScene-DId57ghl.js","/academy/app/workstation/assets/SettlementScene-BH91LLhA.js","/academy/app/workstation/assets/Signal-BZjXAQYv.js","/academy/app/workstation/assets/TrustScene-DOKZ53GR.js","/academy/app/workstation/assets/WorkstationScene-COMO2AzS.js","/academy/app/workstation/assets/_virtual_noshx-pages-DrbN3I-E.js","/academy/app/workstation/assets/amm-D-Fplsos.js","/academy/app/workstation/assets/authority-BLlLRHAS.js","/academy/app/workstation/assets/book-C9qQL3zZ.js","/academy/app/workstation/assets/claims-DYNwV9Et.js","/academy/app/workstation/assets/control-JzdfJkpo.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-FL-K_wWs.js","/academy/app/workstation/assets/deposit-DE4sHQRp.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BH7eDAP8.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CDixQxxi.js","/academy/app/workstation/assets/index-CI4xjWBx.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-BZIuV5mY.js","/academy/app/workstation/assets/issuance-B_QNPH2N.js","/academy/app/workstation/assets/ledgerWatch-DFbE9z8c.js","/academy/app/workstation/assets/live-4usV7Hkb.js","/academy/app/workstation/assets/nft-BFYMcoF6.js","/academy/app/workstation/assets/provenance-okNhpx-Z.js","/academy/app/workstation/assets/registry-CWVvZ-qK.js","/academy/app/workstation/assets/sanctions-GfIak29H.js","/academy/app/workstation/assets/settlement-C8-1OtLz.js","/academy/app/workstation/assets/surveillance-KjE0vnoQ.js","/academy/app/workstation/assets/tabs-fc7p3LzV.js","/academy/app/workstation/assets/threats-CaxAY-Cn.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
