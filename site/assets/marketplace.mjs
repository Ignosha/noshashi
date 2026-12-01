import { receiptFor } from "./asset-risk-receipt.mjs";

const byId = (id) => document.getElementById(`mp-${id}`);
const request = byId("request");
const tool = byId("tool");
const asset = byId("asset");
const result = byId("result");
const status = byId("response-status");
const download = byId("download");
const verifyResult = byId("verify-result");
const receiptStatus = byId("receipt-status");
const origin = location.origin;
let report;

const addressInput = byId("address");
const hashInput = byId("hash");
const tagInput = byId("tag");
const receiptSchemas = new Set(["noshashi.signer-quorum.v1", "noshashi.ticket-capacity.v1", "noshashi.asset-risk.v1", "noshashi.destination-preflight.v1", "noshashi.payment-receipt.v1", "noshashi.stablecoin.v1"]);

const coinInput = byId("coin");
// Stablecoin Desk tools: which input each one takes.
const COIN_TOOLS = {
  "stablecoin-controls": "none", "stablecoin-depth": "none", "stablecoin-supply-log": "none",
  "stablecoin-events": "none", "stablecoin-compare": "all", "stablecoin-crosschain": "all",
  "stablecoin-lookalikes": "wallet", "stablecoin-preflight": "destination", "stablecoin-payment": "hash",
};

function coinPath(name, address) {
  const input = COIN_TOOLS[name];
  const query = new URLSearchParams(input === "all" || input === "wallet" ? {} : { asset: coinInput.value });
  if (input === "wallet") query.set("account", address);
  if (input === "destination") {
    query.set("destination", address);
    if (tagInput.value !== "") query.set("tag", tagInput.value);
  }
  if (input === "hash") query.set("hash", hashInput.value.trim());
  const qs = query.toString();
  return `/api/v1/stablecoin/${name.slice("stablecoin-".length)}${qs ? `?${qs}` : ""}`;
}

function apiPath() {
  const address = addressInput.value.trim();
  if (COIN_TOOLS[tool.value]) return coinPath(tool.value, address);
  if (["signer-quorum", "ticket-capacity"].includes(tool.value)) {
    const query = new URLSearchParams({ account: address });
    if (tool.value === "ticket-capacity") query.set("batch", byId("batch").value);
    return `/api/v1/${tool.value}?${query}`;
  }
  if (tool.value === "payment-receipt") {
    return `/api/v1/payment-receipt?${new URLSearchParams({ hash: hashInput.value.trim() })}`;
  }
  if (tool.value === "destination-preflight") {
    const query = new URLSearchParams({ account: address });
    if (tagInput.value !== "") query.set("tag", tagInput.value);
    return `/api/v1/destination-preflight?${query}`;
  }
  if (tool.value === "issuer-state") return `/api/issuer-state?${new URLSearchParams({ issuer: address })}`;
  if (tool.value === "rippling") return `/api/v1/rippling?${new URLSearchParams({ account: address })}`;

  const query = new URLSearchParams({ issuer: address, currency: byId("currency").value.trim() });
  const size = byId("size").value;
  if (size) query.set("size", size);
  return `/api/v1/asset-risk?${query}`;
}

function updateRequest() {
  const coin = COIN_TOOLS[tool.value];
  const assetRisk = tool.value === "asset-risk";
  const preflight = tool.value === "destination-preflight" || coin === "destination";
  const payment = tool.value === "payment-receipt" || coin === "hash";
  const noAccount = payment || coin === "none" || coin === "all";
  byId("coin-fields").hidden = coinInput.disabled = !coin || coin === "all" || coin === "wallet";
  byId("batch-fields").hidden = byId("batch").disabled = tool.value !== "ticket-capacity";
  asset.hidden = asset.disabled = !assetRisk;
  byId("hash-fields").hidden = hashInput.disabled = !payment;
  byId("account-fields").hidden = addressInput.disabled = noAccount;
  byId("tag-fields").hidden = tagInput.disabled = !preflight;
  byId("address-label").textContent = preflight ? "Destination account" :
    ["rippling", "ticket-capacity", "signer-quorum", "stablecoin-lookalikes"].includes(tool.value) ? "Wallet account" : "Issuing account";
  const url = JSON.stringify(origin + apiPath());
  const snippets = {
    curl: `curl --fail-with-body ${url}`,
    js: `const response = await fetch(${url});\nif (!response.ok) throw new Error(await response.text());\nconsole.log(await response.json());`,
    python: `import json\nfrom urllib.request import urlopen\n\nwith urlopen(${url}, timeout=15) as response:\n    print(json.load(response))`,
  };
  byId("code").textContent = snippets[byId("language").value];
}

function clearReport() {
  report = undefined;
  result.hidden = download.hidden = verifyResult.hidden = true;
}

request.addEventListener("input", () => {
  updateRequest();
  clearReport();
  status.textContent = "Run a check to see the API response.";
});
byId("language").addEventListener("change", updateRequest);

request.addEventListener("submit", async (event) => {
  event.preventDefault();
  const path = apiPath();
  const submit = request.querySelector("button");
  const controls = [tool, coinInput, addressInput, hashInput, tagInput, byId("batch"), byId("currency"), byId("size"), submit];
  clearReport();
  controls.forEach((control) => { control.disabled = true; });
  status.textContent = "Reading the XRP Ledger…";
  try {
    const response = await fetch(path, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(COIN_TOOLS[tool.value] ? 60_000 : 20_000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || data.error || `HTTP ${response.status}`);
    report = data;
    result.textContent = JSON.stringify(data, null, 2);
    result.hidden = download.hidden = false;
    verifyResult.hidden = !receiptSchemas.has(data.schema) || !data.receipt;
    status.textContent = `Response received · HTTP ${response.status}`;
  } catch (error) {
    status.textContent = `Check could not complete. ${error.message}`;
  } finally {
    controls.forEach((control) => { control.disabled = false; });
    updateRequest();
  }
});

const shelf = byId("shelf");
const prev = byId("prev");
const next = byId("next");

function updateShelfControls() {
  prev.disabled = shelf.scrollLeft < 2;
  next.disabled = shelf.scrollLeft + shelf.clientWidth >= shelf.scrollWidth - 2;
}

function stepShelf(direction) {
  const [first, second] = shelf.querySelectorAll("article:not([hidden])");
  if (first && second) shelf.scrollBy({ left: (second.offsetLeft - first.offsetLeft) * direction });
}

prev.parentElement.hidden = false;
prev.addEventListener("click", () => stepShelf(-1));
next.addEventListener("click", () => stepShelf(1));
shelf.addEventListener("scroll", updateShelfControls, { passive: true });
shelf.addEventListener("keydown", (event) => {
  if (event.target !== shelf || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
  event.preventDefault();
  stepShelf(event.key === "ArrowLeft" ? -1 : 1);
});
new ResizeObserver(updateShelfControls).observe(shelf);
updateShelfControls();

const filter = byId("filter");
function filterShelf() {
  const cards = Array.from(shelf.children);
  for (const card of cards) card.hidden = filter.selectedIndex !== 0 && card.dataset.group !== filter.value;
  const count = cards.filter(card => !card.hidden).length;
  byId("count").textContent = `${count} ${count === 1 ? "API" : "APIs"}`;
  shelf.scrollLeft = 0;
  updateShelfControls();
}
byId("filter-wrap").hidden = false;
filter.addEventListener("change", filterShelf);
filterShelf();

document.addEventListener("click", (event) => {
  const selected = event.target.closest("[data-mp-tool]");
  if (!selected || tool.disabled) return;
  tool.value = selected.dataset.mpTool;
  tool.dispatchEvent(new Event("input", { bubbles: true }));
  tool.focus({ preventScroll: true });
});

async function copy(value, status, success) {
  try {
    await navigator.clipboard.writeText(value);
    status.textContent = success;
    return true;
  } catch {
    status.textContent = "Clipboard access was unavailable.";
    return false;
  }
}

byId("copy").addEventListener("click", () => copy(byId("code").textContent, byId("copy-status"), "Request copied."));
byId("share").addEventListener("click", () => copy(origin + "/marketplace/", byId("share-status"), "Marketplace link copied."));

download.addEventListener("click", () => {
  if (!report) return;
  const url = URL.createObjectURL(new Blob([result.textContent], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "noshashi-ledger-response.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
});

verifyResult.addEventListener("click", () => {
  byId("json").value = result.textContent;
  byId("digest").value = "";
  receiptStatus.textContent = "";
  byId("json").focus();
});

const hashPattern = /^[0-9a-f]{64}$/i;
byId("receipt").addEventListener("input", () => { receiptStatus.textContent = ""; });
byId("receipt").addEventListener("submit", async (event) => {
  event.preventDefault();
  const json = byId("json").value;
  const savedDigest = byId("digest").value.trim().toUpperCase();
  if (json.length > 1_000_000) {
    receiptStatus.textContent = "Use an API response under one million characters.";
    return;
  }
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  receiptStatus.textContent = "Calculating digest…";
  try {
    const { receipt, ...body } = JSON.parse(json);
    if (!receiptSchemas.has(body.schema) || receipt?.algorithm !== "SHA-256" ||
        typeof receipt.digest !== "string" || !hashPattern.test(receipt.digest)) {
      throw new Error("Paste a supported NOSHASHI report with a SHA-256 receipt.");
    }
    const digest = await receiptFor(body);
    if (byId("json").value !== json || byId("digest").value.trim().toUpperCase() !== savedDigest) return;
    const receiptMatches = digest === receipt.digest.toUpperCase();
    const savedMatches = digest === savedDigest;
    const message = savedDigest
      ? `Included receipt ${receiptMatches ? "matches" : "does not match"}. Saved digest ${savedMatches ? "matches" : "does not match"}.`
      : `Included receipt ${receiptMatches ? "matches" : "does not match"}.`;
    receiptStatus.textContent = `${message} Computed digest: ${digest}`;
  } catch (error) {
    receiptStatus.textContent = error instanceof SyntaxError ? "Paste valid JSON." : error.message;
  } finally {
    button.disabled = false;
  }
});

updateRequest();

const checkoutButtons = [...document.querySelectorAll("[data-mp-checkout]")];
const checkoutEndpoint = "/api/create-checkout-session";

const marketplaceQuery = new URLSearchParams(location.search);
const sandbox = marketplaceQuery.get("sandbox") === "1";

/**
 * Card checkout and key claim for one product. Rippling and the Stablecoin
 * Desk share the flow: Stripe returns here with ?checkout=<returnFlag> and
 * #claim=<session>, the page asks the server to confirm payment, and the
 * key is shown once.
 */
function setupProduct({ ids, buttons, storageKey, returnFlag, product, claimProduct, hash, startBody, retries = 1 }) {
  const el = (name) => byId(`${ids}${name}`);
  const statusLine = el("checkout-status");
  let session = null;
  try {
    const fromStripe = new URLSearchParams(location.hash.slice(1)).get("claim");
    if (marketplaceQuery.get("checkout") === returnFlag && fromStripe) {
      session = fromStripe;
      sessionStorage.setItem(storageKey, session);
      history.replaceState(null, "", `${location.pathname}#${hash}`);
    } else {
      session = sessionStorage.getItem(storageKey);
    }
  } catch {
    // Without tab storage, the claim fragment stays in the address for a refresh.
    if (marketplaceQuery.get("checkout") === returnFlag) session = new URLSearchParams(location.hash.slice(1)).get("claim");
  }

  if (session) {
    const keyStatus = el("key-status");
    const claimButton = el("key-claim");
    const keyField = el("issued-key");
    const copyButton = el("key-copy");
    el("checkout-return").hidden = false;
    claimButton.hidden = false;
    keyStatus.textContent = "Claim your key after Stripe confirms payment.";
    el("checkout-return").scrollIntoView();

    const claim = async () => {
      claimButton.disabled = true;
      keyStatus.textContent = "Verifying payment…";
      // Stripe can take a few seconds to mark a new subscription paid.
      for (let attempt = 1; attempt <= retries; attempt += 1) {
        try {
          const response = await fetch(checkoutEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ product: claimProduct, sessionId: session }),
          });
          const body = await response.json();
          if (response.ok && typeof body.key === "string") {
            keyField.value = body.key;
            keyField.hidden = copyButton.hidden = el("issued-key-label").hidden = false;
            claimButton.hidden = true;
            keyStatus.textContent = "Payment confirmed. Save your key before leaving this page.";
            return;
          }
          if (response.status !== 403 || attempt === retries) throw new Error(body.error || "Could not claim API key.");
        } catch (error) {
          if (attempt === retries) {
            keyStatus.textContent = error.message;
            claimButton.disabled = false;
            return;
          }
        }
        await new Promise((done) => setTimeout(done, 2500));
      }
    };
    claimButton.addEventListener("click", claim);
    if (retries > 1) claim();

    copyButton.addEventListener("click", async () => {
      if (!await copy(keyField.value, keyStatus, "API key copied. Store it securely.")) return;
      try {
        sessionStorage.removeItem(storageKey);
        history.replaceState(null, "", `${location.pathname}#${hash}`);
      } catch {
        // The key was copied even if browser storage was unavailable.
      }
    });
  }

  (async () => {
    try {
      const response = await fetch(`${checkoutEndpoint}?product=${product}`, { cache: "no-store" });
      if (!response.ok) return;
      const { cardCheckout, sandboxCheckout } = await response.json();
      if (sandbox ? sandboxCheckout !== true : cardCheckout !== true) return;
      for (const button of buttons) {
        if (sandbox) button.textContent = button.textContent.replace(/^Buy /, "Test ");
        button.hidden = false;
      }
      if (sandbox) statusLine.textContent = "Stripe sandbox checkout. Use a Stripe test card.";
    } catch {
      // Invoice ordering remains available when checkout status cannot be read.
    }
  })();

  for (const button of buttons) {
    button.addEventListener("click", async () => {
      buttons.forEach((item) => { item.disabled = true; });
      statusLine.textContent = "Opening Stripe checkout…";
      try {
        const response = await fetch(checkoutEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ ...startBody(button), sandbox }),
        });
        if (!response.ok) throw new Error("Checkout unavailable");
        const { url } = await response.json();
        const checkout = new URL(url);
        if (checkout.origin !== "https://checkout.stripe.com") throw new Error("Unexpected checkout URL");
        location.assign(checkout.href);
      } catch {
        statusLine.textContent = "Card checkout could not open. Retry or request an invoice below.";
        buttons.forEach((item) => { item.disabled = false; });
      }
    });
  }
}

setupProduct({
  ids: "", buttons: checkoutButtons, storageKey: "noshashi.rippling.claim", returnFlag: "submitted",
  product: "rippling-api", claimProduct: "rippling-key-claim", hash: "plans",
  startBody: (button) => ({ product: "rippling-api", plan: button.dataset.mpCheckout }),
});
setupProduct({
  ids: "coin-", buttons: [...document.querySelectorAll("[data-mp-coin-checkout]")],
  storageKey: "noshashi.stablecoin.claim", returnFlag: "stablecoin",
  product: "stablecoin-api", claimProduct: "stablecoin-key-claim", hash: "stablecoin-plans", retries: 6,
  startBody: (button) => ({ product: "stablecoin-api", plan: button.dataset.mpCoinCheckout, from: "marketplace" }),
});
