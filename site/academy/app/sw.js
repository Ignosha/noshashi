/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-a3734f2c39fb7dd82a10";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-H4Vdi5z0.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DC1gJFFi.js","/academy/app/workstation/assets/AgentScene-BwtJ4Ca5.js","/academy/app/workstation/assets/AmmScene-BeKjcieq.js","/academy/app/workstation/assets/AuthScene-BYKJFo4C.js","/academy/app/workstation/assets/AuthorityScene-BMGfIJ_b.js","/academy/app/workstation/assets/BookScene-DflppJFR.js","/academy/app/workstation/assets/ClaimsScene-f2hES55a.js","/academy/app/workstation/assets/ControlScene-BqPcDrDZ.js","/academy/app/workstation/assets/CredentialsScene-DmfqW0B0.js","/academy/app/workstation/assets/DeskScene-l6nTUXAy.js","/academy/app/workstation/assets/DomainsScene-DJxB96qE.js","/academy/app/workstation/assets/GardenScene-MrQyQq4A.js","/academy/app/workstation/assets/Gated-_s_rR_MR.js","/academy/app/workstation/assets/HistoryScene-DZIb5Fwp.js","/academy/app/workstation/assets/InvestigateIssuerButton-D8Yx6hhf.js","/academy/app/workstation/assets/IssuanceScene-BGGtgYQo.js","/academy/app/workstation/assets/LearnScene-BSWDAC7_.js","/academy/app/workstation/assets/LedgerWatchScene-BzIBly9m.js","/academy/app/workstation/assets/LegalScene-Y7uQbYUt.js","/academy/app/workstation/assets/MissionControlScene-D9idqU1E.js","/academy/app/workstation/assets/NetworkScene-BT0dn7y3.js","/academy/app/workstation/assets/NftScene-B6lnj_wN.js","/academy/app/workstation/assets/PassportScene-DovPrTID.js","/academy/app/workstation/assets/PlansScene-DssiNhKx.js","/academy/app/workstation/assets/ProvenanceScene-DwOwjiK4.js","/academy/app/workstation/assets/RevenueScene-ilI7wYCL.js","/academy/app/workstation/assets/RiskScene-DPOqcENz.js","/academy/app/workstation/assets/SafeShopScene-DCXQbWfG.js","/academy/app/workstation/assets/SecurityScene-VYF6o_jR.js","/academy/app/workstation/assets/SettingsScene-BDiOH83b.js","/academy/app/workstation/assets/SettlementScene-Co61E7ct.js","/academy/app/workstation/assets/Signal-DjBgAV9Y.js","/academy/app/workstation/assets/TrustScene-CpiJfEI-.js","/academy/app/workstation/assets/WorkstationScene-etkQVwCu.js","/academy/app/workstation/assets/_virtual_noshx-pages-CVtXyDlY.js","/academy/app/workstation/assets/amm-EQAdbZci.js","/academy/app/workstation/assets/authority-DVSDWewh.js","/academy/app/workstation/assets/book-BDYDtusD.js","/academy/app/workstation/assets/claims-IajddZM8.js","/academy/app/workstation/assets/control-m9La9es8.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DMfHeCWf.js","/academy/app/workstation/assets/deposit-NRVNEYZb.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BaK2my1x.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Bsyt1ldc.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-wJdJ4ht6.js","/academy/app/workstation/assets/investigate-C6IxuzUk.js","/academy/app/workstation/assets/issuance-Ccr9wqtr.js","/academy/app/workstation/assets/ledgerWatch-vO6WzhBh.js","/academy/app/workstation/assets/live-Cs1u6Uzl.js","/academy/app/workstation/assets/nft-CjIMWxdV.js","/academy/app/workstation/assets/provenance-DwQ0dTpV.js","/academy/app/workstation/assets/registry-D6XGh9AW.js","/academy/app/workstation/assets/sanctions-Cz3Db5DE.js","/academy/app/workstation/assets/settlement-Cv9VMbyi.js","/academy/app/workstation/assets/surveillance-Dw7jx-NR.js","/academy/app/workstation/assets/tabs-DydEELk-.js","/academy/app/workstation/assets/threats-c6Xkbuqv.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
