/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-31e54e6e3cd3b274feaa";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-JcZAbFmy.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-BKYUCyRP.js","/academy/app/workstation/assets/AgentScene-7KX69hxp.js","/academy/app/workstation/assets/AmmScene-8RGA2OcS.js","/academy/app/workstation/assets/AuthScene-C4nCJTl9.js","/academy/app/workstation/assets/AuthorityScene-IHnWLg64.js","/academy/app/workstation/assets/BookScene-C31fj6uP.js","/academy/app/workstation/assets/ClaimsScene-DPYVR4_5.js","/academy/app/workstation/assets/ControlScene-DJGuW76X.js","/academy/app/workstation/assets/CredentialsScene-DTF2-_Ff.js","/academy/app/workstation/assets/DeskScene-CkbZyoor.js","/academy/app/workstation/assets/DomainsScene-DhTMTi_v.js","/academy/app/workstation/assets/GardenScene-BdSevaWE.js","/academy/app/workstation/assets/Gated-TILWQtzy.js","/academy/app/workstation/assets/HistoryScene-9Shvk7t6.js","/academy/app/workstation/assets/InvestigateIssuerButton-Df7OyEZo.js","/academy/app/workstation/assets/IssuanceScene--nfAHZ4T.js","/academy/app/workstation/assets/LearnScene-DXzEYx2G.js","/academy/app/workstation/assets/LedgerWatchScene-C3UCPs5Q.js","/academy/app/workstation/assets/LegalScene-BPkf7Jve.js","/academy/app/workstation/assets/MissionControlScene-rfgKoHB-.js","/academy/app/workstation/assets/NetworkScene-D4SFXbLl.js","/academy/app/workstation/assets/NftScene-DjWiGb_8.js","/academy/app/workstation/assets/PassportScene-CldZUC62.js","/academy/app/workstation/assets/PlansScene-RE-SD-bC.js","/academy/app/workstation/assets/ProvenanceScene-Bl4HsdIe.js","/academy/app/workstation/assets/RevenueScene-DnwGjuPj.js","/academy/app/workstation/assets/RiskScene-DOq5Ijb0.js","/academy/app/workstation/assets/SafeShopScene-D9hepeIa.js","/academy/app/workstation/assets/SecurityScene-DLSPfD7H.js","/academy/app/workstation/assets/SettingsScene-CxA6UnZP.js","/academy/app/workstation/assets/SettlementScene-WzG_2V-p.js","/academy/app/workstation/assets/Signal-DaELEh8z.js","/academy/app/workstation/assets/TrustScene-CL2IL2Fu.js","/academy/app/workstation/assets/WorkstationScene-HnIu_jD_.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-htLRdxgE.js","/academy/app/workstation/assets/authority-DG7Zdjp3.js","/academy/app/workstation/assets/book-C8rQt2lO.js","/academy/app/workstation/assets/claims-8w-3I0Uh.js","/academy/app/workstation/assets/control-Co5IU8tb.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-CbHjwEME.js","/academy/app/workstation/assets/deposit-DANl5jTJ.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BRgjRmHU.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-C7Ro8UZS.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-CnyE8mDi.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/investigate-D_QDtP8T.js","/academy/app/workstation/assets/issuance-CGj2CDth.js","/academy/app/workstation/assets/ledgerWatch-m4hgoMnh.js","/academy/app/workstation/assets/live-CSHA3ueT.js","/academy/app/workstation/assets/nft-DMnSgnuR.js","/academy/app/workstation/assets/provenance-LiwO-BlR.js","/academy/app/workstation/assets/registry-DEq5ODFO.js","/academy/app/workstation/assets/sanctions-k0EM3Jol.js","/academy/app/workstation/assets/settlement-JDdCc42t.js","/academy/app/workstation/assets/surveillance-DjHtTVwg.js","/academy/app/workstation/assets/tabs-7V3srEAl.js","/academy/app/workstation/assets/threats-CFwcj8My.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
