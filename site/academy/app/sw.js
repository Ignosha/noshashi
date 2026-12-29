/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-6303f2d820002370a377";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DLorCGk6.css","/academy/app/assets/index-DgpBJi4X.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-DcF2GE-q.js","/academy/app/workstation/assets/AgentScene-VbSHNLys.js","/academy/app/workstation/assets/AmmScene-DpELR30k.js","/academy/app/workstation/assets/AuthScene-BvmGywj0.js","/academy/app/workstation/assets/AuthorityScene-BWMRcMHa.js","/academy/app/workstation/assets/BookScene-DoraNb4u.js","/academy/app/workstation/assets/ClaimsScene-6eRLtV0c.js","/academy/app/workstation/assets/ControlScene-hNZ5NNiZ.js","/academy/app/workstation/assets/CredentialsScene-AOZljSwG.js","/academy/app/workstation/assets/DeskScene-C6jN1xJ9.js","/academy/app/workstation/assets/DomainsScene-0V938Eac.js","/academy/app/workstation/assets/GardenScene-CZFzYZ47.js","/academy/app/workstation/assets/Gated-CNmYD6pE.js","/academy/app/workstation/assets/HistoryScene-ClhisPbw.js","/academy/app/workstation/assets/InvestigateIssuerButton-BrIhsQts.js","/academy/app/workstation/assets/IssuanceScene-CpkRR4CV.js","/academy/app/workstation/assets/LearnScene-C0GB6Tvd.js","/academy/app/workstation/assets/LedgerWatchScene-ZqT54iDP.js","/academy/app/workstation/assets/LegalScene-DFl5RT3e.js","/academy/app/workstation/assets/MissionControlScene-DxEUSOxU.js","/academy/app/workstation/assets/NetworkScene-CyuAP7jx.js","/academy/app/workstation/assets/NftScene-B7ltMxlS.js","/academy/app/workstation/assets/PassportScene-CVrPYawx.js","/academy/app/workstation/assets/PlansScene-znw5ao7H.js","/academy/app/workstation/assets/ProvenanceScene-C8dFopHp.js","/academy/app/workstation/assets/RevenueScene-Bbp6VUw-.js","/academy/app/workstation/assets/RiskScene-I_LOA7Pc.js","/academy/app/workstation/assets/SafeShopScene-DjJ_PXRq.js","/academy/app/workstation/assets/SecurityScene-CysuEyoU.js","/academy/app/workstation/assets/SettingsScene-DnubLCuE.js","/academy/app/workstation/assets/SettlementScene-DfQqdpAG.js","/academy/app/workstation/assets/Signal-eBCsAoPr.js","/academy/app/workstation/assets/TrustScene-ydTXIvrA.js","/academy/app/workstation/assets/WorkstationScene-D_xL4nAG.js","/academy/app/workstation/assets/_virtual_noshx-pages-CwYWUvim.js","/academy/app/workstation/assets/amm-xzmzDTn8.js","/academy/app/workstation/assets/authority-DgpNsEkD.js","/academy/app/workstation/assets/book-yRCOekpx.js","/academy/app/workstation/assets/claims-DxssdutU.js","/academy/app/workstation/assets/control-cWb4Q760.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-B1R6zq5y.js","/academy/app/workstation/assets/deposit-rGWwUeaK.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CBCBE8HP.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-DGBrm8xo.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DxRFp5KU.js","/academy/app/workstation/assets/index-uQMuVj2w.css","/academy/app/workstation/assets/investigate-JajaCJge.js","/academy/app/workstation/assets/issuance-BBy-XVYz.js","/academy/app/workstation/assets/ledgerWatch-CX76COTN.js","/academy/app/workstation/assets/live-CEUgEyTQ.js","/academy/app/workstation/assets/nft-BLvFQRjB.js","/academy/app/workstation/assets/provenance-D4X0dRPJ.js","/academy/app/workstation/assets/registry-BDI5uFUN.js","/academy/app/workstation/assets/sanctions-BY90c-cX.js","/academy/app/workstation/assets/settlement-DwLHf0ah.js","/academy/app/workstation/assets/surveillance-BYG16nEx.js","/academy/app/workstation/assets/tabs-CmAXo78-.js","/academy/app/workstation/assets/threats-BQx8vZ9w.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
