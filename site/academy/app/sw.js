/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-f6f7e6494123f855b029";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DLorCGk6.css","/academy/app/assets/index-DgpBJi4X.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-HGpHqsBn.js","/academy/app/workstation/assets/AgentScene-2R2cOycq.js","/academy/app/workstation/assets/AmmScene-ZMDuJKW4.js","/academy/app/workstation/assets/AuthScene-DY8TAPEC.js","/academy/app/workstation/assets/AuthorityScene-CqONHIfN.js","/academy/app/workstation/assets/BookScene-DU7_PITh.js","/academy/app/workstation/assets/ClaimsScene-zUe5_gWp.js","/academy/app/workstation/assets/ControlScene-B5C5vaUQ.js","/academy/app/workstation/assets/CredentialsScene-BkARIVFM.js","/academy/app/workstation/assets/DeskScene-BNbf8FRP.js","/academy/app/workstation/assets/DomainsScene-Wi-a3sqW.js","/academy/app/workstation/assets/GardenScene--kwgqL8M.js","/academy/app/workstation/assets/Gated-BqxlzpTn.js","/academy/app/workstation/assets/HistoryScene-D2ZaK9Zw.js","/academy/app/workstation/assets/InvestigateIssuerButton-P0xqxyOG.js","/academy/app/workstation/assets/IssuanceScene-DsI7jOzr.js","/academy/app/workstation/assets/LearnScene-CfHdMILz.js","/academy/app/workstation/assets/LedgerWatchScene-B26_yajH.js","/academy/app/workstation/assets/LegalScene-Bk6L3uM4.js","/academy/app/workstation/assets/MissionControlScene-BTYXg-1g.js","/academy/app/workstation/assets/NetworkScene-BWqoy8TM.js","/academy/app/workstation/assets/NftScene-CXV63GPd.js","/academy/app/workstation/assets/PassportScene-DttSMdFA.js","/academy/app/workstation/assets/PlansScene-i8OihYwv.js","/academy/app/workstation/assets/ProvenanceScene-DrEdPBZn.js","/academy/app/workstation/assets/RevenueScene-CYLVj1BR.js","/academy/app/workstation/assets/RiskScene-C86T6VgL.js","/academy/app/workstation/assets/SafeShopScene-C5wdFFfg.js","/academy/app/workstation/assets/SecurityScene-DdoS6HrV.js","/academy/app/workstation/assets/SettingsScene-CyCzgXP9.js","/academy/app/workstation/assets/SettlementScene-C4pCDpRF.js","/academy/app/workstation/assets/Signal-Dy_8EUBj.js","/academy/app/workstation/assets/TrustScene-0XmiggzH.js","/academy/app/workstation/assets/WorkstationScene-DwOk7-xa.js","/academy/app/workstation/assets/_virtual_noshx-pages-C9OAOG7u.js","/academy/app/workstation/assets/amm-DwHjR7XH.js","/academy/app/workstation/assets/authority-C9mVs4Al.js","/academy/app/workstation/assets/book-D845HQQF.js","/academy/app/workstation/assets/claims-DauC5Ndr.js","/academy/app/workstation/assets/control-Bg_Pz0Ma.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DsPyhOnk.js","/academy/app/workstation/assets/deposit-KtzxqXcc.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CGY_0jOX.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-Cfsx5sbp.js","/academy/app/workstation/assets/index-DG9MA_jU.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-uQMuVj2w.css","/academy/app/workstation/assets/investigate-BC3r3TPg.js","/academy/app/workstation/assets/issuance-Xa_akhE9.js","/academy/app/workstation/assets/ledgerWatch-D4P-gdV5.js","/academy/app/workstation/assets/live-BmObSz9P.js","/academy/app/workstation/assets/nft-BndJsPbB.js","/academy/app/workstation/assets/provenance-yjXRCMWF.js","/academy/app/workstation/assets/registry-8um3-4wM.js","/academy/app/workstation/assets/sanctions-DiksARLY.js","/academy/app/workstation/assets/settlement-DPNWXJHg.js","/academy/app/workstation/assets/surveillance-s-gNjecH.js","/academy/app/workstation/assets/tabs-B5XLAJKt.js","/academy/app/workstation/assets/threats-DNoLL26s.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
