/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-fca432028f00065801f7";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-DLorCGk6.css","/academy/app/assets/index-DgpBJi4X.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-D96M0vsm.js","/academy/app/workstation/assets/AgentScene-LQWXma-8.js","/academy/app/workstation/assets/AmmScene-CY08YgGD.js","/academy/app/workstation/assets/AuthScene-BTwBAIm4.js","/academy/app/workstation/assets/AuthorityScene-DuQ-JkbL.js","/academy/app/workstation/assets/BookScene-s8C_1X0R.js","/academy/app/workstation/assets/ClaimsScene-Cjg84nuz.js","/academy/app/workstation/assets/ControlScene-BfwSq6AU.js","/academy/app/workstation/assets/CredentialsScene-BkR74SEg.js","/academy/app/workstation/assets/DeskScene-DBrP0WEz.js","/academy/app/workstation/assets/DomainsScene-8b4wE4YY.js","/academy/app/workstation/assets/GardenScene-CxLJVgM7.js","/academy/app/workstation/assets/Gated-HL0xeYy4.js","/academy/app/workstation/assets/HistoryScene-CEr3820r.js","/academy/app/workstation/assets/InvestigateIssuerButton-BhPAzwoY.js","/academy/app/workstation/assets/IssuanceScene-BSH7jtgd.js","/academy/app/workstation/assets/LearnScene-Dl8QYGcr.js","/academy/app/workstation/assets/LedgerWatchScene-BqmANQi6.js","/academy/app/workstation/assets/LegalScene-BCdpAXZY.js","/academy/app/workstation/assets/MissionControlScene-CiM2lpNp.js","/academy/app/workstation/assets/NetworkScene-A5PaOmTJ.js","/academy/app/workstation/assets/NftScene-BCXmtggK.js","/academy/app/workstation/assets/PassportScene-DTJsEdbc.js","/academy/app/workstation/assets/PlansScene-D9souiUm.js","/academy/app/workstation/assets/ProvenanceScene-CfK5Jzj9.js","/academy/app/workstation/assets/RevenueScene-C7xcLv0N.js","/academy/app/workstation/assets/RiskScene-3nzWNOQh.js","/academy/app/workstation/assets/SafeShopScene-BKbVPIMJ.js","/academy/app/workstation/assets/SecurityScene-BTht2p00.js","/academy/app/workstation/assets/SettingsScene-DD7DbZDc.js","/academy/app/workstation/assets/SettlementScene-BLhoPuVY.js","/academy/app/workstation/assets/Signal-C5sW83mQ.js","/academy/app/workstation/assets/TrustScene-DhxUMvue.js","/academy/app/workstation/assets/WorkstationScene-BRq5LuGF.js","/academy/app/workstation/assets/_virtual_noshx-pages-DrbN3I-E.js","/academy/app/workstation/assets/amm-DVSvi8Li.js","/academy/app/workstation/assets/authority-vlkaPybP.js","/academy/app/workstation/assets/book-D9Pm7yPf.js","/academy/app/workstation/assets/claims-C-A8-wkM.js","/academy/app/workstation/assets/control-fWR_3VAE.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-oY6tk4Pm.js","/academy/app/workstation/assets/deposit-DaLZRSSg.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-Bvv-gYyJ.js","/academy/app/workstation/assets/index-ByArviI_.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-CaQLMbc0.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-uQMuVj2w.css","/academy/app/workstation/assets/investigate-BdAvFKw1.js","/academy/app/workstation/assets/issuance-BMlBKdCi.js","/academy/app/workstation/assets/ledgerWatch-vWkycxzm.js","/academy/app/workstation/assets/live-Bo5LpoSG.js","/academy/app/workstation/assets/nft-B0lzYCwv.js","/academy/app/workstation/assets/provenance-DYGBwfH6.js","/academy/app/workstation/assets/registry-CyJx2pI1.js","/academy/app/workstation/assets/sanctions-Y3w6ySp0.js","/academy/app/workstation/assets/settlement-C_GaYtDE.js","/academy/app/workstation/assets/surveillance-BppeqXRl.js","/academy/app/workstation/assets/tabs-BkWipxVx.js","/academy/app/workstation/assets/threats-DN0iU7Gy.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
