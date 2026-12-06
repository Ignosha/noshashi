/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-690337730b9f1fbb7b8f";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-JcZAbFmy.js","/academy/app/assets/index-Nt1mZ41A.css","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-ClfykWIB.js","/academy/app/workstation/assets/AgentScene-LsfCloJa.js","/academy/app/workstation/assets/AmmScene-DfDRZJMe.js","/academy/app/workstation/assets/AuthScene-D-VkWqvS.js","/academy/app/workstation/assets/AuthorityScene-slDnUbm2.js","/academy/app/workstation/assets/BookScene-Boj5xccv.js","/academy/app/workstation/assets/ClaimsScene-DCiDRfRs.js","/academy/app/workstation/assets/ControlScene-DfienDAZ.js","/academy/app/workstation/assets/CredentialsScene-CB8cvpeW.js","/academy/app/workstation/assets/DeskScene-D1XlB0xB.js","/academy/app/workstation/assets/DomainsScene-D2MABmKd.js","/academy/app/workstation/assets/GardenScene-BRU8yeyZ.js","/academy/app/workstation/assets/Gated-Bj1ZRz1x.js","/academy/app/workstation/assets/HistoryScene-DXgfl_XB.js","/academy/app/workstation/assets/InvestigateIssuerButton-DVy2-1np.js","/academy/app/workstation/assets/IssuanceScene-De8WDxNJ.js","/academy/app/workstation/assets/LearnScene-5HcMZ3t0.js","/academy/app/workstation/assets/LedgerWatchScene-GijXHVCg.js","/academy/app/workstation/assets/LegalScene-B8kK3C1M.js","/academy/app/workstation/assets/MissionControlScene-VGOiLsmX.js","/academy/app/workstation/assets/NetworkScene-ayxubQJf.js","/academy/app/workstation/assets/NftScene-D_BIB2o5.js","/academy/app/workstation/assets/PassportScene-CKtYoq36.js","/academy/app/workstation/assets/PlansScene-I4cOrd6T.js","/academy/app/workstation/assets/ProvenanceScene-BE9AtNZK.js","/academy/app/workstation/assets/RevenueScene-Be6j2gNR.js","/academy/app/workstation/assets/RiskScene-COrCEAKz.js","/academy/app/workstation/assets/SafeShopScene-CeXI4mgj.js","/academy/app/workstation/assets/SecurityScene-BiHq7C3q.js","/academy/app/workstation/assets/SettingsScene-CZY62miz.js","/academy/app/workstation/assets/SettlementScene-CsM9X0D6.js","/academy/app/workstation/assets/Signal-BJBThPM8.js","/academy/app/workstation/assets/TrustScene-BZoFT0XA.js","/academy/app/workstation/assets/WorkstationScene-C3RV5TJO.js","/academy/app/workstation/assets/_virtual_noshx-pages-CVtXyDlY.js","/academy/app/workstation/assets/amm-Br_7br1m.js","/academy/app/workstation/assets/authority-DrAa_k3Y.js","/academy/app/workstation/assets/book-i239Lpwp.js","/academy/app/workstation/assets/claims-CrIRRxTs.js","/academy/app/workstation/assets/control-BJg4HcyH.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-Bbkzl7Dm.js","/academy/app/workstation/assets/deposit-BCsehiws.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-B-y90eWn.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CkjSJ4Xf.css","/academy/app/workstation/assets/index-CnN2TI2f.js","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DrdYzm2c.js","/academy/app/workstation/assets/investigate-DDpFVF-5.js","/academy/app/workstation/assets/issuance-d7zOzLSy.js","/academy/app/workstation/assets/ledgerWatch-vAA1qTZ4.js","/academy/app/workstation/assets/live-CqQZI1QM.js","/academy/app/workstation/assets/nft-D6R_CDSQ.js","/academy/app/workstation/assets/provenance-obOXU8AL.js","/academy/app/workstation/assets/registry-B1v5Ike1.js","/academy/app/workstation/assets/sanctions-DcFC3kq_.js","/academy/app/workstation/assets/settlement-4Zc8OQy5.js","/academy/app/workstation/assets/surveillance-D4KthwMP.js","/academy/app/workstation/assets/tabs-Ufu7LTs3.js","/academy/app/workstation/assets/threats-BUyXwtln.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
