/* Generated with a content hash and complete core/workstation asset list.
 * A failed precache never activates. Existing clients opt in to a consistent reload.
 * Progress/certificates live in localStorage, which this worker never touches.
 */
const CACHE = "noshashi-academy-a5fb376f766e161c2e01";
const PRECACHE = ["/academy/app/app-icon.svg","/academy/app/assets/atkinson-hyperlegible-latin-400-normal-BKTgBNmI.woff2","/academy/app/assets/atkinson-hyperlegible-latin-700-normal-BriLmxM2.woff2","/academy/app/assets/core-DV6XEvTN.js","/academy/app/assets/index-BMYQgib3.css","/academy/app/assets/index-CgW0kii6.js","/academy/app/index.html","/academy/app/manifest.webmanifest","/academy/app/workstation/app-icon.svg","/academy/app/workstation/assets/AccountScene-8Y1bAWu-.js","/academy/app/workstation/assets/AgentScene-FdaI0cWA.js","/academy/app/workstation/assets/AmmScene-C2HXd_mB.js","/academy/app/workstation/assets/AuthScene-BzdhzGe-.js","/academy/app/workstation/assets/AuthorityScene-C6W6SoUM.js","/academy/app/workstation/assets/BookScene-DnL_W91K.js","/academy/app/workstation/assets/ClaimsScene-BWP3fCMW.js","/academy/app/workstation/assets/ControlScene-0i0KWV8P.js","/academy/app/workstation/assets/CredentialsScene-H7hmooFO.js","/academy/app/workstation/assets/DeskScene-C87vEgMS.js","/academy/app/workstation/assets/DomainsScene-BabRsdST.js","/academy/app/workstation/assets/GardenScene-CtDKqfEc.js","/academy/app/workstation/assets/Gated-C-2pmU4-.js","/academy/app/workstation/assets/HistoryScene-sY5_J7b7.js","/academy/app/workstation/assets/InvestigateIssuerButton-BXNqzCGS.js","/academy/app/workstation/assets/IssuanceScene-BHxlj_4J.js","/academy/app/workstation/assets/LearnScene-PyV58B8f.js","/academy/app/workstation/assets/LedgerWatchScene-D2iO0-5j.js","/academy/app/workstation/assets/LegalScene-J_4UrkdK.js","/academy/app/workstation/assets/MissionControlScene-w-PMq4QT.js","/academy/app/workstation/assets/NetworkScene-DbMSFHWx.js","/academy/app/workstation/assets/NftScene-CPL_Pfhz.js","/academy/app/workstation/assets/PassportScene-CpaKdU4t.js","/academy/app/workstation/assets/PlansScene-ChCgnc3s.js","/academy/app/workstation/assets/ProvenanceScene-92ZusfM7.js","/academy/app/workstation/assets/RevenueScene-6xt5J-qj.js","/academy/app/workstation/assets/RiskScene-BRR4GPfv.js","/academy/app/workstation/assets/SafeShopScene-VmmNiWAa.js","/academy/app/workstation/assets/SecurityScene-DkaBMJ0w.js","/academy/app/workstation/assets/SettingsScene-Dyv0UGPA.js","/academy/app/workstation/assets/SettlementScene-017XGNhY.js","/academy/app/workstation/assets/Signal-DUaEo3fW.js","/academy/app/workstation/assets/TrustScene-Dj5-07q2.js","/academy/app/workstation/assets/WorkstationScene-CKgW91Xg.js","/academy/app/workstation/assets/_virtual_noshx-pages-Cqx3ELzh.js","/academy/app/workstation/assets/amm-kZGY2-_f.js","/academy/app/workstation/assets/authority-BtAyrAze.js","/academy/app/workstation/assets/book-DOFFTqQv.js","/academy/app/workstation/assets/claims-D1oTeIpj.js","/academy/app/workstation/assets/control-CjzvP0TJ.js","/academy/app/workstation/assets/core-DhEqZVGG.js","/academy/app/workstation/assets/counterparty-DbfE14eF.js","/academy/app/workstation/assets/deposit-jAzQ12ql.js","/academy/app/workstation/assets/event-C9aqpjCI.js","/academy/app/workstation/assets/index-4TsafWB4.js","/academy/app/workstation/assets/index-BlPnH21l.js","/academy/app/workstation/assets/index-Btfm_Iy6.js","/academy/app/workstation/assets/index-C6vaIspU.js","/academy/app/workstation/assets/index-CLSJ4cO9.js","/academy/app/workstation/assets/index-Ce7DLMSL.js","/academy/app/workstation/assets/index-CtxQcn8M.js","/academy/app/workstation/assets/index-DEwGTzlN.css","/academy/app/workstation/assets/index-DWAWkcyj.js","/academy/app/workstation/assets/index-DsuSTGSQ.js","/academy/app/workstation/assets/investigate-D3ADruqG.js","/academy/app/workstation/assets/issuance-CurDc1jM.js","/academy/app/workstation/assets/ledgerWatch-C2GWxWBf.js","/academy/app/workstation/assets/live-DYOJUsUv.js","/academy/app/workstation/assets/nft-DArj98uV.js","/academy/app/workstation/assets/provenance-68EO-z4M.js","/academy/app/workstation/assets/registry-CXhCTRb0.js","/academy/app/workstation/assets/sanctions-BbuKLVWj.js","/academy/app/workstation/assets/settlement-CDE4vff9.js","/academy/app/workstation/assets/surveillance-BHLKo5dP.js","/academy/app/workstation/assets/tabs-B24Je0CH.js","/academy/app/workstation/assets/threats-BdZ2N4qI.js","/academy/app/workstation/assets/window-CC_fwzcp.js","/academy/app/workstation/index.html"];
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
