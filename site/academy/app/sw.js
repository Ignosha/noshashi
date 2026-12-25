/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-aa914d4a7d06269a9178";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-C5mhSTBm.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-Chu7IApO.js","/academy/app/workstation/assets/AgentScene-Bl2SRpQi.js","/academy/app/workstation/assets/AmmScene-CB-d9Pm1.js","/academy/app/workstation/assets/AuthScene-CWq6M9Hj.js","/academy/app/workstation/assets/AuthorityScene-WBjk-hXd.js","/academy/app/workstation/assets/BookScene-Bt52FHXc.js","/academy/app/workstation/assets/ClaimsScene-BOZIoLwm.js","/academy/app/workstation/assets/ControlScene-DTggVDBF.js","/academy/app/workstation/assets/CredentialsScene-BBEwPJAg.js","/academy/app/workstation/assets/DeskScene-ulUZavl_.js","/academy/app/workstation/assets/DomainsScene-CIa6jMjp.js","/academy/app/workstation/assets/GardenScene-BtDrC21H.js","/academy/app/workstation/assets/Gated-B8scYXCG.js","/academy/app/workstation/assets/HistoryScene-1xbHb5Xw.js","/academy/app/workstation/assets/InvestigateIssuerButton-D3SeFXRU.js","/academy/app/workstation/assets/IssuanceScene-DNYCHZtX.js","/academy/app/workstation/assets/LearnScene-D-GDj9dJ.js","/academy/app/workstation/assets/LedgerWatchScene-pM_ebBP-.js","/academy/app/workstation/assets/LegalScene-BSM1ZxEx.js","/academy/app/workstation/assets/MissionControlScene-875fzchR.js","/academy/app/workstation/assets/NetworkScene-DIJwXFp2.js","/academy/app/workstation/assets/NftScene-rWJrcY1o.js","/academy/app/workstation/assets/PassportScene-B1aUJc8y.js","/academy/app/workstation/assets/PlansScene-C6OHqs-S.js","/academy/app/workstation/assets/ProvenanceScene-pQL7vYIH.js","/academy/app/workstation/assets/RevenueScene-BdP1hvkd.js","/academy/app/workstation/assets/RiskScene-BZQWohG7.js","/academy/app/workstation/assets/SafeShopScene-TQpCfeyu.js","/academy/app/workstation/assets/SecurityScene-D8D_CdGK.js","/academy/app/workstation/assets/SettingsScene-0MFH5sZW.js","/academy/app/workstation/assets/SettlementScene-BbHlj4qv.js","/academy/app/workstation/assets/Signal-CdtsWGlg.js","/academy/app/workstation/assets/TrustScene-C9eK2lvh.js","/academy/app/workstation/assets/WorkstationScene-DzdSDHU_.js","/academy/app/workstation/assets/_virtual_noshx-pages-DrbN3I-E.js","/academy/app/workstation/assets/amm-CeXxznSD.js","/academy/app/workstation/assets/authority-BmTCSLgV.js","/academy/app/workstation/assets/book-DIHQdEb_.js","/academy/app/workstation/assets/claims-DFn2fUvb.js","/academy/app/workstation/assets/control-CsQqYvti.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DhqiKrXF.js","/academy/app/workstation/assets/deposit-nxDVs08Y.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-6_FjlnBa.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-CVy3Hut2.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-Cn1u0q6m.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-D8fZS5Ua.js","/academy/app/workstation/assets/issuance-XusaZnL0.js","/academy/app/workstation/assets/ledgerWatch-CdI8pT7p.js","/academy/app/workstation/assets/live-BYzEadRx.js","/academy/app/workstation/assets/nft-BPDjlg5a.js","/academy/app/workstation/assets/provenance-D7T1C3_D.js","/academy/app/workstation/assets/registry-B36x-OnH.js","/academy/app/workstation/assets/sanctions-BV2OCb9D.js","/academy/app/workstation/assets/settlement-CtgAFyHu.js","/academy/app/workstation/assets/surveillance-DPE_rwqz.js","/academy/app/workstation/assets/tabs-BSI5voE9.js","/academy/app/workstation/assets/threats-siSevrUN.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
