/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-353bc4a962bb297bb2c0";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DEf1JpRF.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-gzYyvP_0.js","/academy/app/workstation/assets/AgentScene-AHlYxGpH.js","/academy/app/workstation/assets/AmmScene-Bp6_64Rs.js","/academy/app/workstation/assets/AuthScene-DXI8TPdP.js","/academy/app/workstation/assets/AuthorityScene-Cicb7KUG.js","/academy/app/workstation/assets/BookScene-DrkvNEmI.js","/academy/app/workstation/assets/ClaimsScene-Cm36psGP.js","/academy/app/workstation/assets/ControlScene-B9xjLciT.js","/academy/app/workstation/assets/CredentialsScene-Yqpr--HD.js","/academy/app/workstation/assets/DeskScene-B2_eNSEF.js","/academy/app/workstation/assets/DomainsScene-C-UxY9Y-.js","/academy/app/workstation/assets/GardenScene-D93LEajo.js","/academy/app/workstation/assets/Gated-Bl2DmOe4.js","/academy/app/workstation/assets/HistoryScene-DDxzNi-4.js","/academy/app/workstation/assets/InvestigateIssuerButton-C_B7_qn6.js","/academy/app/workstation/assets/IssuanceScene-CSOtHGoN.js","/academy/app/workstation/assets/LearnScene-hXwUwDc6.js","/academy/app/workstation/assets/LedgerWatchScene-Bqeez-Sh.js","/academy/app/workstation/assets/LegalScene-BfjPwj06.js","/academy/app/workstation/assets/MissionControlScene-C54g9yvh.js","/academy/app/workstation/assets/NetworkScene-DaQ9jCGG.js","/academy/app/workstation/assets/NftScene-DGhWcvV7.js","/academy/app/workstation/assets/PassportScene-CseWfTrc.js","/academy/app/workstation/assets/PlansScene-CM-dYJpN.js","/academy/app/workstation/assets/ProvenanceScene-Cu-J4ZwQ.js","/academy/app/workstation/assets/RevenueScene-a8wEOZM6.js","/academy/app/workstation/assets/RiskScene-BlxaMJS0.js","/academy/app/workstation/assets/SafeShopScene-DzJ3PbfR.js","/academy/app/workstation/assets/SecurityScene-B9WSaibb.js","/academy/app/workstation/assets/SettingsScene-B326xD8e.js","/academy/app/workstation/assets/SettlementScene-k1XoTWAT.js","/academy/app/workstation/assets/Signal-DfCUnimc.js","/academy/app/workstation/assets/TrustScene-CplCj86b.js","/academy/app/workstation/assets/WorkstationScene-CtSlTYdh.js","/academy/app/workstation/assets/_virtual_noshx-pages-DrbN3I-E.js","/academy/app/workstation/assets/amm-Uc_BLspo.js","/academy/app/workstation/assets/authority-5iYuWCHW.js","/academy/app/workstation/assets/book-DkWlM7vq.js","/academy/app/workstation/assets/claims-D1sS3pr7.js","/academy/app/workstation/assets/control-CFJ4vJvY.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-QhWWjrBt.js","/academy/app/workstation/assets/deposit-tcn504Qo.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-B6ikT75U.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-CnIXfgAi.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DfPuJ7_a.js","/academy/app/workstation/assets/investigate-Dw2Vzzqe.js","/academy/app/workstation/assets/issuance-DRr1FcMC.js","/academy/app/workstation/assets/ledgerWatch-Fq3qzIuL.js","/academy/app/workstation/assets/live-u9BDE4cH.js","/academy/app/workstation/assets/nft-BInc20fT.js","/academy/app/workstation/assets/provenance-DO-0bM3J.js","/academy/app/workstation/assets/registry-DAG70ZQt.js","/academy/app/workstation/assets/sanctions-ClOwZdjA.js","/academy/app/workstation/assets/settlement-B5wAD-2C.js","/academy/app/workstation/assets/surveillance-AiePlvXe.js","/academy/app/workstation/assets/tabs-kOddYMH6.js","/academy/app/workstation/assets/threats-D14OfRXu.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
