/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-623e1da82832b911dea3";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-H4Vdi5z0.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-oZSWCqEe.js","/academy/app/workstation/assets/AgentScene-CIk7m5K0.js","/academy/app/workstation/assets/AmmScene-Bz643q4T.js","/academy/app/workstation/assets/AuthScene-DHpmt-Ww.js","/academy/app/workstation/assets/AuthorityScene-9y1gcKxu.js","/academy/app/workstation/assets/BookScene-3YR62c8Q.js","/academy/app/workstation/assets/ClaimsScene-BsTtqCoV.js","/academy/app/workstation/assets/ControlScene-DTmUq0AJ.js","/academy/app/workstation/assets/CredentialsScene-NFbrRVzL.js","/academy/app/workstation/assets/DeskScene-0yKlvre9.js","/academy/app/workstation/assets/DomainsScene-DdyDIlRc.js","/academy/app/workstation/assets/GardenScene-Bt3crzyz.js","/academy/app/workstation/assets/Gated-BKca92Yf.js","/academy/app/workstation/assets/HistoryScene-A5gI1BRV.js","/academy/app/workstation/assets/InvestigateIssuerButton-CFLVjfpm.js","/academy/app/workstation/assets/IssuanceScene-DNWDDLH3.js","/academy/app/workstation/assets/LearnScene-DMbcUZhl.js","/academy/app/workstation/assets/LedgerWatchScene-CZWcEvDJ.js","/academy/app/workstation/assets/LegalScene-CDRy16tO.js","/academy/app/workstation/assets/MissionControlScene-BSugknt3.js","/academy/app/workstation/assets/NetworkScene-bVBFEo6_.js","/academy/app/workstation/assets/NftScene-De13LGj5.js","/academy/app/workstation/assets/PassportScene-vEdrrwch.js","/academy/app/workstation/assets/PlansScene-BwmmFK-7.js","/academy/app/workstation/assets/ProvenanceScene-C23stlsI.js","/academy/app/workstation/assets/RevenueScene-CkSDuuxM.js","/academy/app/workstation/assets/RiskScene-CEOkJVfW.js","/academy/app/workstation/assets/SafeShopScene-D4O7dVAR.js","/academy/app/workstation/assets/SecurityScene-Cetv0K9g.js","/academy/app/workstation/assets/SettingsScene-CQx2gF0Y.js","/academy/app/workstation/assets/SettlementScene-DtRKYDwt.js","/academy/app/workstation/assets/Signal-DXLODusE.js","/academy/app/workstation/assets/TrustScene-BkxlSzGn.js","/academy/app/workstation/assets/WorkstationScene-DV-hMDSr.js","/academy/app/workstation/assets/_virtual_noshx-pages-DJ1J8Xna.js","/academy/app/workstation/assets/amm-BkNW2aq3.js","/academy/app/workstation/assets/authority-BGFuCr9b.js","/academy/app/workstation/assets/book-DNnQHL3b.js","/academy/app/workstation/assets/claims-pcHJaROH.js","/academy/app/workstation/assets/control-0flQDC9L.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-BMPS37WK.js","/academy/app/workstation/assets/deposit-C_0tNoxq.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BJ81bepq.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-ByHNAgRp.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-p3GTtJEY.js","/academy/app/workstation/assets/investigate-DbEQthkP.js","/academy/app/workstation/assets/issuance-CJRHc0cR.js","/academy/app/workstation/assets/ledgerWatch-D2bUj1zC.js","/academy/app/workstation/assets/live-OqPhSWna.js","/academy/app/workstation/assets/nft-lVidLzUQ.js","/academy/app/workstation/assets/provenance-Nifzvtwt.js","/academy/app/workstation/assets/registry-DvefVbE9.js","/academy/app/workstation/assets/sanctions-CoSGK7Kn.js","/academy/app/workstation/assets/settlement-C8U6uM9Y.js","/academy/app/workstation/assets/surveillance-CtVNI_QU.js","/academy/app/workstation/assets/tabs-BOUFi559.js","/academy/app/workstation/assets/threats-OyydGV7d.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
