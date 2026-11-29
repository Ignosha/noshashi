/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-07b55b164194510f9e18";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-JcZAbFmy.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DVvIlu_n.js","/academy/app/workstation/assets/AgentScene-JV2_CSUI.js","/academy/app/workstation/assets/AmmScene-BPnyLo4e.js","/academy/app/workstation/assets/AuthScene-C_fI_juo.js","/academy/app/workstation/assets/AuthorityScene-BCccKZnI.js","/academy/app/workstation/assets/BookScene-Bob_abCF.js","/academy/app/workstation/assets/ClaimsScene-Cl_6v5xL.js","/academy/app/workstation/assets/ControlScene-CyHj3fgZ.js","/academy/app/workstation/assets/CredentialsScene-Cs8f9xQU.js","/academy/app/workstation/assets/DeskScene-BCvq_w3H.js","/academy/app/workstation/assets/DomainsScene-BWqZdgkn.js","/academy/app/workstation/assets/GardenScene-B8gdug81.js","/academy/app/workstation/assets/Gated-q6JM3Ymv.js","/academy/app/workstation/assets/HistoryScene-D9qhTOng.js","/academy/app/workstation/assets/InvestigateIssuerButton-zebRAOWx.js","/academy/app/workstation/assets/IssuanceScene-8Gm0Xhqf.js","/academy/app/workstation/assets/LearnScene-ESNiE5V3.js","/academy/app/workstation/assets/LedgerWatchScene--PWoawh8.js","/academy/app/workstation/assets/LegalScene-CagUK4yq.js","/academy/app/workstation/assets/MissionControlScene-DFKz3J69.js","/academy/app/workstation/assets/NetworkScene-8kpFUD50.js","/academy/app/workstation/assets/NftScene-BOnWKloq.js","/academy/app/workstation/assets/PassportScene-BhDp2p9b.js","/academy/app/workstation/assets/PlansScene-C1F0G20u.js","/academy/app/workstation/assets/ProvenanceScene-BtYuTVj8.js","/academy/app/workstation/assets/RevenueScene-cVR6tadT.js","/academy/app/workstation/assets/RiskScene-DPG5NQxO.js","/academy/app/workstation/assets/SafeShopScene-DnmuXEgd.js","/academy/app/workstation/assets/SecurityScene-nVEBnvth.js","/academy/app/workstation/assets/SettingsScene-D65hR3cR.js","/academy/app/workstation/assets/SettlementScene-2xX2v9BC.js","/academy/app/workstation/assets/Signal-CjMDD1B9.js","/academy/app/workstation/assets/TrustScene-Bgrj1lx5.js","/academy/app/workstation/assets/WorkstationScene-majyJJpR.js","/academy/app/workstation/assets/_virtual_noshx-pages-BMuM20-X.js","/academy/app/workstation/assets/amm-11lRFn-C.js","/academy/app/workstation/assets/authority-BgjF2LyP.js","/academy/app/workstation/assets/book-DOyXPGRO.js","/academy/app/workstation/assets/claims-B6ERTDQ8.js","/academy/app/workstation/assets/control-NBMUi0Tp.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-CbnUTiDK.js","/academy/app/workstation/assets/deposit-CmsIkuq2.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-6tTFK1iu.js","/academy/app/workstation/assets/index-BYZykU80.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-Dd6Yrxsi.js","/academy/app/workstation/assets/investigate-C6qsIZsF.js","/academy/app/workstation/assets/issuance-BPK4_3c9.js","/academy/app/workstation/assets/ledgerWatch-CGDHKs4-.js","/academy/app/workstation/assets/live-BSb3H3c6.js","/academy/app/workstation/assets/nft-DTPOHJps.js","/academy/app/workstation/assets/provenance-BefOYMjt.js","/academy/app/workstation/assets/registry-BvDTos-1.js","/academy/app/workstation/assets/sanctions-Cz0aypCB.js","/academy/app/workstation/assets/settlement-BV_F-HCU.js","/academy/app/workstation/assets/surveillance-CFoDOgHC.js","/academy/app/workstation/assets/tabs-DKXdoacU.js","/academy/app/workstation/assets/threats-CS60w4bo.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
