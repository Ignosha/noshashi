/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-cf3f286db3397832d6ff";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-BMYQgib3.css","/academy/app/assets/index-CgW0kii6.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-CkJowuEQ.js","/academy/app/workstation/assets/AgentScene-DTunvH4M.js","/academy/app/workstation/assets/AmmScene-DNsYamAd.js","/academy/app/workstation/assets/AuthScene-BAORF1QZ.js","/academy/app/workstation/assets/AuthorityScene-C2G_9_b1.js","/academy/app/workstation/assets/BookScene-CwKYJ51m.js","/academy/app/workstation/assets/ClaimsScene-6wHppHUs.js","/academy/app/workstation/assets/ControlScene-EUJdDVPe.js","/academy/app/workstation/assets/CredentialsScene-CU4CvBZ6.js","/academy/app/workstation/assets/DeskScene-bgdhgG0Y.js","/academy/app/workstation/assets/DomainsScene-D9eXm7QH.js","/academy/app/workstation/assets/GardenScene-DomAt8s3.js","/academy/app/workstation/assets/Gated-ClGwoQKw.js","/academy/app/workstation/assets/HistoryScene-CIFRMvqi.js","/academy/app/workstation/assets/InvestigateIssuerButton-B90EVBDA.js","/academy/app/workstation/assets/IssuanceScene-DhF8tk7v.js","/academy/app/workstation/assets/LearnScene-Cv9zz1uP.js","/academy/app/workstation/assets/LedgerWatchScene-Bu4WHHoq.js","/academy/app/workstation/assets/LegalScene-VsRk50ZR.js","/academy/app/workstation/assets/MissionControlScene-Bj1kuvAy.js","/academy/app/workstation/assets/NetworkScene-CCHoN6h2.js","/academy/app/workstation/assets/NftScene-D8DUs-qR.js","/academy/app/workstation/assets/PassportScene-CCkLjzE5.js","/academy/app/workstation/assets/PlansScene-Bjdds0zC.js","/academy/app/workstation/assets/ProvenanceScene-RrStU8tg.js","/academy/app/workstation/assets/RevenueScene-C7tBb5tq.js","/academy/app/workstation/assets/RiskScene-BDufb4Sk.js","/academy/app/workstation/assets/SafeShopScene-BvnpumyD.js","/academy/app/workstation/assets/SecurityScene-CFGzDv_V.js","/academy/app/workstation/assets/SettingsScene-6LUfTrpM.js","/academy/app/workstation/assets/SettlementScene-DQeWez_N.js","/academy/app/workstation/assets/Signal-DASY9cNc.js","/academy/app/workstation/assets/TrustScene-CdNRJNif.js","/academy/app/workstation/assets/WorkstationScene-B0w3H0EK.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-DnoledUY.js","/academy/app/workstation/assets/authority-9pDT_17Z.js","/academy/app/workstation/assets/book-B7w5CeEr.js","/academy/app/workstation/assets/claims-CSZ5N5fK.js","/academy/app/workstation/assets/control-ZuQxBeY7.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-BUXdI-LM.js","/academy/app/workstation/assets/deposit-DOYovzEh.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-CRvvANvL.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-DEwGTzlN.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DyWWwB8E.js","/academy/app/workstation/assets/index-aPi4BBog.js","/academy/app/workstation/assets/investigate-BwmF4stf.js","/academy/app/workstation/assets/issuance-bdmirMyX.js","/academy/app/workstation/assets/ledgerWatch-CUt8nYE6.js","/academy/app/workstation/assets/live-DbIDAoV6.js","/academy/app/workstation/assets/nft-CNWKLpV6.js","/academy/app/workstation/assets/provenance-CrWSZSrc.js","/academy/app/workstation/assets/registry-CQS7koq8.js","/academy/app/workstation/assets/sanctions-7iGVZcSe.js","/academy/app/workstation/assets/settlement-DSAxpXYK.js","/academy/app/workstation/assets/surveillance-DrDkt8Ai.js","/academy/app/workstation/assets/tabs-CW6-hx_N.js","/academy/app/workstation/assets/threats-c8RGh_N0.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
