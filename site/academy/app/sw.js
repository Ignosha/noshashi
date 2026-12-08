/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-b44367d841da1bbb1614";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-H4Vdi5z0.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DTpVG-gV.js","/academy/app/workstation/assets/AgentScene-BEaDKMd_.js","/academy/app/workstation/assets/AmmScene-BMLFn7GD.js","/academy/app/workstation/assets/AuthScene-CY5gCfG-.js","/academy/app/workstation/assets/AuthorityScene-CHAppBUO.js","/academy/app/workstation/assets/BookScene-BHtewV7P.js","/academy/app/workstation/assets/ClaimsScene-B2yCqqUw.js","/academy/app/workstation/assets/ControlScene-KKIpdr7x.js","/academy/app/workstation/assets/CredentialsScene-B_x_F4lB.js","/academy/app/workstation/assets/DeskScene-K7dC5dOF.js","/academy/app/workstation/assets/DomainsScene-BTCsn_Ni.js","/academy/app/workstation/assets/GardenScene-CHoL5GT-.js","/academy/app/workstation/assets/Gated-svhf9bKv.js","/academy/app/workstation/assets/HistoryScene-VxFIdLIC.js","/academy/app/workstation/assets/InvestigateIssuerButton-v6gf7Uvh.js","/academy/app/workstation/assets/IssuanceScene-BcE86AoH.js","/academy/app/workstation/assets/LearnScene-D3j9ytLs.js","/academy/app/workstation/assets/LedgerWatchScene-Dlj6f3fl.js","/academy/app/workstation/assets/LegalScene-D_yZJPPO.js","/academy/app/workstation/assets/MissionControlScene-CI1aT86t.js","/academy/app/workstation/assets/NetworkScene-kB_aM_oq.js","/academy/app/workstation/assets/NftScene-Bb4BuTSG.js","/academy/app/workstation/assets/PassportScene-BHU69Zg4.js","/academy/app/workstation/assets/PlansScene-DI-dUVbq.js","/academy/app/workstation/assets/ProvenanceScene-CNDZKVHE.js","/academy/app/workstation/assets/RevenueScene-dvTryUSY.js","/academy/app/workstation/assets/RiskScene-GMtM9sDs.js","/academy/app/workstation/assets/SafeShopScene-DroBQX4d.js","/academy/app/workstation/assets/SecurityScene-kMzoHXl3.js","/academy/app/workstation/assets/SettingsScene-ByxVTOPf.js","/academy/app/workstation/assets/SettlementScene-BY-sak7K.js","/academy/app/workstation/assets/Signal-C3LnfIZM.js","/academy/app/workstation/assets/TrustScene-tK2Y3wEe.js","/academy/app/workstation/assets/WorkstationScene-UcksfYIt.js","/academy/app/workstation/assets/_virtual_noshx-pages-lQHBuHSZ.js","/academy/app/workstation/assets/amm-CDlSRksn.js","/academy/app/workstation/assets/authority-B4hlRYAK.js","/academy/app/workstation/assets/book-fX5XV0Wv.js","/academy/app/workstation/assets/claims-WjLBdJQ1.js","/academy/app/workstation/assets/control-Cw1zCxKn.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-B7u1wf-0.js","/academy/app/workstation/assets/deposit-DJ1kwanh.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BKMGzJHU.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C5KQKFnB.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-D2ns6zeT.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-CirDcXoo.js","/academy/app/workstation/assets/issuance-YXs51B6E.js","/academy/app/workstation/assets/ledgerWatch-RPpu_dMz.js","/academy/app/workstation/assets/live-DWBy0DWV.js","/academy/app/workstation/assets/nft-PVRQymxu.js","/academy/app/workstation/assets/provenance-DTj3fAsc.js","/academy/app/workstation/assets/registry-BFNau7eA.js","/academy/app/workstation/assets/sanctions-B2iZh2J6.js","/academy/app/workstation/assets/settlement-DqO4s5M3.js","/academy/app/workstation/assets/surveillance-DPKVO0Qw.js","/academy/app/workstation/assets/tabs-DoIaA9MH.js","/academy/app/workstation/assets/threats-Bd6OA1gR.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
