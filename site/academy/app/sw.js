/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-3f68193a282200d0fa12";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-BI6SWZ9b.js","/academy/app/assets/index-DLorCGk6.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-J64lNFYH.js","/academy/app/workstation/assets/AgentScene-C3JERFZs.js","/academy/app/workstation/assets/AmmScene-DZtRIy-b.js","/academy/app/workstation/assets/AuthScene-D1UQoulo.js","/academy/app/workstation/assets/AuthorityScene-09Psp7nm.js","/academy/app/workstation/assets/BookScene-BpR6Oj4t.js","/academy/app/workstation/assets/ClaimsScene-Ba-fewwa.js","/academy/app/workstation/assets/ControlScene-LuhyD9ij.js","/academy/app/workstation/assets/CredentialsScene-DigqcA9R.js","/academy/app/workstation/assets/DeskScene-CZ2S1usm.js","/academy/app/workstation/assets/DomainsScene-BW8XQLkF.js","/academy/app/workstation/assets/GardenScene-ssipK-46.js","/academy/app/workstation/assets/Gated-CjGRFeWB.js","/academy/app/workstation/assets/HistoryScene-Bl93USwF.js","/academy/app/workstation/assets/InvestigateIssuerButton-BvEYfFJB.js","/academy/app/workstation/assets/IssuanceScene-CokZbO6b.js","/academy/app/workstation/assets/LearnScene-Doso1lNt.js","/academy/app/workstation/assets/LedgerWatchScene-DoXpX4QC.js","/academy/app/workstation/assets/LegalScene-Cf0LEGHB.js","/academy/app/workstation/assets/MissionControlScene-DPf-Vc_U.js","/academy/app/workstation/assets/NetworkScene-BAmaLKbj.js","/academy/app/workstation/assets/NftScene-CFPykrG2.js","/academy/app/workstation/assets/PassportScene-Djqbesiu.js","/academy/app/workstation/assets/PlansScene-BHftDYNo.js","/academy/app/workstation/assets/ProvenanceScene-tTGgrGEe.js","/academy/app/workstation/assets/RevenueScene-DLhL98jp.js","/academy/app/workstation/assets/RiskScene-BZ0tRL47.js","/academy/app/workstation/assets/SafeShopScene-CEUdXLEM.js","/academy/app/workstation/assets/SecurityScene-CRw-SsZK.js","/academy/app/workstation/assets/SettingsScene-a5rDOGI3.js","/academy/app/workstation/assets/SettlementScene-BYNh7Z8I.js","/academy/app/workstation/assets/Signal-B9ZpGyfO.js","/academy/app/workstation/assets/TrustScene-xhdcj_CQ.js","/academy/app/workstation/assets/WorkstationScene-BCG21HaG.js","/academy/app/workstation/assets/_virtual_noshx-pages-rxxRN-6s.js","/academy/app/workstation/assets/amm-DZuLtspY.js","/academy/app/workstation/assets/authority-CUkiXeLD.js","/academy/app/workstation/assets/book-CT6Z_dLi.js","/academy/app/workstation/assets/claims-CRFeAfgD.js","/academy/app/workstation/assets/control-C0izMX9s.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-BLCx0lAk.js","/academy/app/workstation/assets/deposit-DYzhLwrO.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BB2Q0U-S.js","/academy/app/workstation/assets/index-BBwB2J0R.js","/academy/app/workstation/assets/index-BiuURTG6.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-uQMuVj2w.css","/academy/app/workstation/assets/investigate-Cc7GEcEg.js","/academy/app/workstation/assets/issuance-DCQdL00N.js","/academy/app/workstation/assets/ledgerWatch-AeMdL-kn.js","/academy/app/workstation/assets/live-BO8pdFBJ.js","/academy/app/workstation/assets/nft-BQUhDMBe.js","/academy/app/workstation/assets/provenance-7s7I77MR.js","/academy/app/workstation/assets/registry-NeFEizfw.js","/academy/app/workstation/assets/sanctions-U95A9dw_.js","/academy/app/workstation/assets/settlement-CirUuOeK.js","/academy/app/workstation/assets/surveillance-B7GZwCqK.js","/academy/app/workstation/assets/tabs-BhPbqCAt.js","/academy/app/workstation/assets/threats-DcZCbVo4.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
