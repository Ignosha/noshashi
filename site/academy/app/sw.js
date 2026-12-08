/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-9f4d2c16c57a592d3def";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-H4Vdi5z0.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-RmDIcrFU.js","/academy/app/workstation/assets/AgentScene-CTAWSYqL.js","/academy/app/workstation/assets/AmmScene-Du-5O12c.js","/academy/app/workstation/assets/AuthScene-BGDMUeNE.js","/academy/app/workstation/assets/AuthorityScene-D6M_7dEL.js","/academy/app/workstation/assets/BookScene-Cvrjniy5.js","/academy/app/workstation/assets/ClaimsScene-y5FC71Gx.js","/academy/app/workstation/assets/ControlScene-DMWXPvAT.js","/academy/app/workstation/assets/CredentialsScene-CY-3QLEX.js","/academy/app/workstation/assets/DeskScene-am2vt9LQ.js","/academy/app/workstation/assets/DomainsScene-Byh6euGt.js","/academy/app/workstation/assets/GardenScene-DW8iuZQR.js","/academy/app/workstation/assets/Gated-CrUvgi1H.js","/academy/app/workstation/assets/HistoryScene-ctbzSH6p.js","/academy/app/workstation/assets/InvestigateIssuerButton-Dcial97E.js","/academy/app/workstation/assets/IssuanceScene-DUcOR-CL.js","/academy/app/workstation/assets/LearnScene-CZfu2Sv2.js","/academy/app/workstation/assets/LedgerWatchScene-CRe1JyC_.js","/academy/app/workstation/assets/LegalScene-Dj7SPiEX.js","/academy/app/workstation/assets/MissionControlScene-BqNp3Zu1.js","/academy/app/workstation/assets/NetworkScene-IkJ4ZjRf.js","/academy/app/workstation/assets/NftScene-BXALshXy.js","/academy/app/workstation/assets/PassportScene-1viDIEsW.js","/academy/app/workstation/assets/PlansScene-DIjdT9tA.js","/academy/app/workstation/assets/ProvenanceScene-D4L6wN7b.js","/academy/app/workstation/assets/RevenueScene-CUFbVzwA.js","/academy/app/workstation/assets/RiskScene-DdnE76r8.js","/academy/app/workstation/assets/SafeShopScene-DT0W3Yie.js","/academy/app/workstation/assets/SecurityScene-DlK6uc5a.js","/academy/app/workstation/assets/SettingsScene-CZAjB0Yh.js","/academy/app/workstation/assets/SettlementScene-DOCjPupH.js","/academy/app/workstation/assets/Signal-CQqwkR_n.js","/academy/app/workstation/assets/TrustScene-LM5dq0lx.js","/academy/app/workstation/assets/WorkstationScene-DvoiN9_a.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-DdbPnJpN.js","/academy/app/workstation/assets/authority-BEJReyRK.js","/academy/app/workstation/assets/book-DcM3JFEb.js","/academy/app/workstation/assets/claims-9ca8xu0L.js","/academy/app/workstation/assets/control-DGrTZnie.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-Cq0qAe2x.js","/academy/app/workstation/assets/deposit-CFb67L98.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CEnDkn5S.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DxDY1qwf.js","/academy/app/workstation/assets/index-MgP1Q-uW.js","/academy/app/workstation/assets/investigate-Dz4hQhmF.js","/academy/app/workstation/assets/issuance-DFr_lrgz.js","/academy/app/workstation/assets/ledgerWatch-CIWDuwrh.js","/academy/app/workstation/assets/live-C5uDNFOT.js","/academy/app/workstation/assets/nft-D8I-ADfK.js","/academy/app/workstation/assets/provenance-B9KeOJni.js","/academy/app/workstation/assets/registry-GovYVptv.js","/academy/app/workstation/assets/sanctions-BLDQSjr7.js","/academy/app/workstation/assets/settlement-C5Zuea-e.js","/academy/app/workstation/assets/surveillance-BxZA4r7X.js","/academy/app/workstation/assets/tabs-zNZtzJYp.js","/academy/app/workstation/assets/threats-80T4nNZI.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
