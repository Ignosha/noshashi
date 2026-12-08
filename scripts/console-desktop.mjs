const APPS = [
  { id: "tools", label: "API Tools", icon: "▦", shortcut: "cx-mode-gui" },
  { id: "terminal", label: "Terminal", icon: "&gt;_", shortcut: "cx-mode-terminal" },
  { id: "assistant", label: "NOSH-X", icon: "✧" },
  { id: "browser", label: "Browser", icon: "◎" },
  { id: "settings", label: "Settings", icon: "⚙" },
];

function appWindow(app, body) {
  const { id, label, icon } = app;
  return `<section class="desk-window" id="desk-${id}" data-desk-window="${id}" aria-labelledby="desk-title-${id}" tabindex="-1" hidden>
    <header class="desk-titlebar">
      <h2 id="desk-title-${id}"><span aria-hidden="true">${icon}</span> ${label}</h2>
      <div class="desk-window-controls">
        <button type="button" data-window-action="minimize" aria-label="Minimize ${label}">−</button>
        <button type="button" data-window-action="maximize" aria-label="Maximize ${label}" aria-pressed="false">□</button>
        <button type="button" data-window-action="close" aria-label="Close ${label}">×</button>
      </div>
    </header>
    <div class="desk-window-body">${body}</div>
  </section>`;
}

export function renderConsoleDesktop(tools, terminal) {
  const settings = `<div class="desk-app-content">
    <h3>Wallpaper</h3>
    <fieldset id="desk-wallpapers"><legend class="sr-only">Choose wallpaper</legend>
      <label><input type="radio" name="desk-wallpaper" value="seal" checked> Ledger seal</label>
      <label><input type="radio" name="desk-wallpaper" value="grid"> Ledger grid</label>
      <label><input type="radio" name="desk-wallpaper" value="plain"> Solid</label>
      <label id="desk-custom-option" hidden><input type="radio" name="desk-wallpaper" value="custom"> Your image</label>
    </fieldset>
    <label class="desk-file" for="desk-wallpaper-file">Choose an image <span>JPEG, PNG or WebP, up to 1 MB</span></label>
    <input id="desk-wallpaper-file" type="file" accept="image/jpeg,image/png,image/webp">
    <p class="pv-note">Wallpaper preferences are saved on this browser. Images stay on your device.</p>
    <p id="desk-wallpaper-status" role="status"></p>
  </div>`;
  const browser = `<div class="desk-app-content">
    <form id="desk-address-form" class="desk-address">
      <label class="sr-only" for="desk-address">Page address</label>
      <input id="desk-address" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https:// or /docs/">
      <button type="submit">Go</button>
    </form>
    <nav class="desk-bookmarks" aria-label="Bookmarks">
      <button type="button" data-bookmark="/docs/">Docs</button>
      <button type="button" data-bookmark="/docs/api/">API reference</button>
      <button type="button" data-bookmark="/developers/">Developers</button>
      <a id="desk-browser-external" target="_blank" rel="noopener noreferrer" hidden>Open full page ↗</a>
    </nav>
    <p id="desk-browser-status" role="status">Open NOSHASHI docs here. Other sites open in a new tab.</p>
    <article id="desk-reader" aria-label="Documentation reader"></article>
  </div>`;
  const bodies = { tools, terminal, assistant: '<div id="desk-chat" class="desk-app-content"></div>', browser, settings };

  return `<section class="ledger-desktop" id="ledger-desktop" aria-label="NOSHASHI Ledger Desk" data-wallpaper="seal">
  <div class="desk-system">
    <button type="button" id="desk-home" aria-label="Show desktop"><img src="/favicon.svg" alt="" width="26" height="26"> <span>NOSHASHI <em>Ledger Desk</em></span></button>
    <p class="cx-ledger" id="cx-ledger" data-state="connecting" aria-live="off">
      <span>XRPL Mainnet</span><span>Validated <b id="cx-ledger-index">—</b></span><span id="cx-ledger-age">connecting…</span><span id="cx-ledger-src"></span>
    </p>
    <button type="button" id="cx-palette-open" aria-haspopup="dialog"><span>Launch</span> <kbd>⌘/Ctrl K</kbd></button>
  </div>
  <div class="desk-stage" id="desk-stage">
    <div class="desk-wallpaper" aria-hidden="true"></div>
    <div class="desk-welcome" id="desk-welcome">
      <p class="desk-kicker">XRPL WORKSTATION</p>
      <h1>Ledger <em>Desk</em></h1>
      <p>Verify payments, review issuers, and inspect funded liquidity.</p>
      <div class="desk-quick">
        <button type="button" data-desk-tool="intent">Check a payment <span aria-hidden="true">↗</span></button>
        <button type="button" data-desk-tool="authority">Review an issuer <span aria-hidden="true">↗</span></button>
        <a href="/console/linux/">Boot Linux VM <span aria-hidden="true">↗</span></a>
      </div>
      <noscript><p>Enable JavaScript to open the desktop, or read the <a href="/developers/">API documentation</a>.</p></noscript>
    </div>
    <div class="desk-boot" id="desk-boot" role="status" hidden><img src="/favicon.svg" width="58" height="58" alt=""><p>Starting Ledger Desk…</p></div>
    ${APPS.map(app => appWindow(app, bodies[app.id])).join("\n")}
  </div>
  <nav class="desk-dock" aria-label="Desktop applications">
    ${APPS.map(({ id, label, icon, shortcut }) => `<button type="button"${shortcut ? ` id="${shortcut}"` : ""} data-desk-launch="${id}" aria-controls="desk-${id}" aria-expanded="false"><span aria-hidden="true">${icon}</span> ${label}</button>`).join("\n    ")}
  </nav>
</section>`;
}
