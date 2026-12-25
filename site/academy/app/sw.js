/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-6ef11fb3161d2ca88428";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DEf1JpRF.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-B7fBIXPR.js","/academy/app/workstation/assets/AgentScene-LvwcFIZy.js","/academy/app/workstation/assets/AmmScene-_LR0OYKh.js","/academy/app/workstation/assets/AuthScene-BqPn2xlz.js","/academy/app/workstation/assets/AuthorityScene-1DC7H4Yn.js","/academy/app/workstation/assets/BookScene-B1CI25Jn.js","/academy/app/workstation/assets/ClaimsScene-CMRUOkov.js","/academy/app/workstation/assets/ControlScene-DlSpYvYZ.js","/academy/app/workstation/assets/CredentialsScene-_A1fiUEZ.js","/academy/app/workstation/assets/DeskScene-BHqHLthv.js","/academy/app/workstation/assets/DomainsScene-CJWaR-VC.js","/academy/app/workstation/assets/GardenScene-Dq21ZfsO.js","/academy/app/workstation/assets/Gated-BWaXYGa4.js","/academy/app/workstation/assets/HistoryScene-BI1CybVv.js","/academy/app/workstation/assets/InvestigateIssuerButton-gCDFANWh.js","/academy/app/workstation/assets/IssuanceScene-B7g_-6W0.js","/academy/app/workstation/assets/LearnScene-Cumyczvm.js","/academy/app/workstation/assets/LedgerWatchScene-Do6SiqUG.js","/academy/app/workstation/assets/LegalScene-B_d36o0k.js","/academy/app/workstation/assets/MissionControlScene-DQwUu_9C.js","/academy/app/workstation/assets/NetworkScene-DgLHA711.js","/academy/app/workstation/assets/NftScene-DNR7DnoP.js","/academy/app/workstation/assets/PassportScene-D0fhB-ed.js","/academy/app/workstation/assets/PlansScene-D8a5OnXL.js","/academy/app/workstation/assets/ProvenanceScene-eT5YPpQe.js","/academy/app/workstation/assets/RevenueScene-CEpAAWgk.js","/academy/app/workstation/assets/RiskScene-KHtTnZHj.js","/academy/app/workstation/assets/SafeShopScene-jbVFOy_R.js","/academy/app/workstation/assets/SecurityScene-DH41cmSM.js","/academy/app/workstation/assets/SettingsScene-DWRXP603.js","/academy/app/workstation/assets/SettlementScene-v1M8JglT.js","/academy/app/workstation/assets/Signal-BEe5NmiF.js","/academy/app/workstation/assets/TrustScene-C2CHZ7Gd.js","/academy/app/workstation/assets/WorkstationScene-ePo0F378.js","/academy/app/workstation/assets/_virtual_noshx-pages-dajKAl3q.js","/academy/app/workstation/assets/amm-DbduI4EQ.js","/academy/app/workstation/assets/authority-ClQMd3VX.js","/academy/app/workstation/assets/book-BuWYiygf.js","/academy/app/workstation/assets/claims-CivJW1Di.js","/academy/app/workstation/assets/control-D468oLYo.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-BCQU6csu.js","/academy/app/workstation/assets/deposit-BWxMga91.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-BusWo91d.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-CTUsPZsn.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DPaVhcn0.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-CoKayaSC.js","/academy/app/workstation/assets/issuance-CWbxz5Qg.js","/academy/app/workstation/assets/ledgerWatch-B5G9-SkJ.js","/academy/app/workstation/assets/live-CZ8qTBY6.js","/academy/app/workstation/assets/nft-Ch4JvRKU.js","/academy/app/workstation/assets/provenance-DnMKzSql.js","/academy/app/workstation/assets/registry-DIoxZbwn.js","/academy/app/workstation/assets/sanctions-v8j62NmR.js","/academy/app/workstation/assets/settlement-CX95itzK.js","/academy/app/workstation/assets/surveillance-DnaDvwYo.js","/academy/app/workstation/assets/tabs-B4bNv8Yq.js","/academy/app/workstation/assets/threats-x9YV7B5y.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
