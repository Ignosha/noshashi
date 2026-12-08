(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const desktop = byId("ledger-desktop");
  if (!desktop) return;

  const stage = byId("desk-stage");
  const welcome = byId("desk-welcome");
  const home = byId("desk-home");
  const apps = new Map();
  const stack = [];
  const compact = window.matchMedia("(max-width: 760px)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function refreshWindows() {
    const active = stack.at(-1);
    welcome.hidden = stack.length > 0;
    for (const [id, app] of apps) {
      const visible = stack.includes(id);
      const front = id === active;
      app.window.hidden = !visible;
      app.window.inert = compact.matches && !front;
      app.window.toggleAttribute("data-active", front);
      app.window.style.zIndex = String(stack.indexOf(id) + 2);
      app.launcher.dataset.state = front ? "active" : visible ? "open" : app.opened ? "minimized" : "closed";
      app.launcher.setAttribute("aria-expanded", String(visible && (!compact.matches || front)));
    }
  }

  function focusApp(id) {
    if (!id) return home.focus();
    apps.get(id).window.focus({ preventScroll: true });
  }

  function open(id, focus = true) {
    const app = apps.get(id);
    if (!app) return;
    const previous = stack.indexOf(id);
    if (previous >= 0) stack.splice(previous, 1);
    stack.push(id);
    app.opened = true;
    refreshWindows();
    if (focus) focusApp(id);
  }

  function dismiss(id, close) {
    const app = apps.get(id);
    if (close) {
      app.opened = false;
      app.window.style.removeProperty("left");
      app.window.style.removeProperty("top");
      maximize(app, false);
    }
    stack.splice(stack.indexOf(id), 1);
    refreshWindows();
    if (stack.length) focusApp(stack.at(-1));
    else app.launcher.focus();
  }

  function maximize(app, on) {
    app.window.toggleAttribute("data-maximized", on);
    app.maximize.setAttribute("aria-pressed", String(on));
    app.maximize.setAttribute("aria-label", (on ? "Restore " : "Maximize ") + app.label);
  }

  function constrainWindow(win, x, y) {
    const right = Math.max(0, stage.clientWidth - win.offsetWidth);
    const bottom = Math.max(0, stage.clientHeight - win.offsetHeight);
    win.style.left = Math.min(right, Math.max(0, x)) + "px";
    win.style.top = Math.min(bottom, Math.max(0, y)) + "px";
  }

  for (const launcher of desktop.querySelectorAll("[data-desk-launch]")) {
    const id = launcher.dataset.deskLaunch;
    const win = byId("desk-" + id);
    const titlebar = win.querySelector(".desk-titlebar");
    const app = { launcher, window: win, maximize: win.querySelector('[data-window-action="maximize"]'), label: launcher.textContent.trim().replace(/^\S+\s+/, ""), opened: false };
    apps.set(id, app);
    launcher.addEventListener("click", () => open(id));
    win.addEventListener("pointerdown", () => open(id, false));
    win.addEventListener("focusin", () => open(id, false));
    win.addEventListener("click", event => {
      const button = event.target.closest("[data-window-action]");
      if (!button) return;
      if (button.dataset.windowAction === "maximize") maximize(app, !win.hasAttribute("data-maximized"));
      else dismiss(id, button.dataset.windowAction === "close");
    });
    let drag = null;
    titlebar.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.target.closest("button") || compact.matches || win.hasAttribute("data-maximized")) return;
      titlebar.setPointerCapture(event.pointerId);
      drag = { x: event.clientX - win.offsetLeft, y: event.clientY - win.offsetTop };
    });
    titlebar.addEventListener("pointermove", event => {
      if (drag) constrainWindow(win, event.clientX - drag.x, event.clientY - drag.y);
    });
    titlebar.addEventListener("lostpointercapture", () => { drag = null; });
  }

  home.addEventListener("click", () => {
    stack.length = 0;
    refreshWindows();
  });
  compact.addEventListener("change", refreshWindows);
  window.addEventListener("resize", () => {
    if (compact.matches) return;
    for (const id of stack) {
      const win = apps.get(id).window;
      if (win.style.left && !win.hasAttribute("data-maximized")) {
        constrainWindow(win, win.offsetLeft, win.offsetTop);
      }
    }
  });

  function ready() {
    if (reducedMotion.matches || stack.length) return;
    const boot = byId("desk-boot");
    boot.hidden = false;
    setTimeout(() => { boot.hidden = true; }, 420);
  }

  window.NoshashiDesktop = { open, ready };
  refreshWindows();

  const wallpaperOptions = byId("desk-wallpapers");
  const wallpaperFile = byId("desk-wallpaper-file");
  const wallpaperStatus = byId("desk-wallpaper-status");
  const wallpaperKey = "nsh-desktop-wallpaper";
  const imageKey = "nsh-desktop-wallpaper-image";
  const fileLimit = 1024 * 1024;
  const imageType = /^image\/(jpeg|png|webp)$/;
  let customImage = null;
  let imageRequest = 0;

  function applyWallpaper(mode) {
    const option = [...wallpaperOptions.querySelectorAll("input")].find(input => input.value === mode);
    if (!option || (mode === "custom" && !customImage)) return;
    option.checked = true;
    desktop.dataset.wallpaper = mode;
    desktop.style.setProperty("--desk-custom-wallpaper", mode === "custom" ? 'url("' + customImage + '")' : "none");
  }

  try {
    const savedImage = localStorage.getItem(imageKey);
    if (savedImage && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(savedImage)) {
      customImage = savedImage;
      byId("desk-custom-option").hidden = false;
    }
    applyWallpaper(localStorage.getItem(wallpaperKey) || "seal");
  } catch {
    // Storage may be disabled. Wallpaper changes still work for this session.
  }

  function saveWallpaper(mode, newImage) {
    applyWallpaper(mode);
    try {
      if (newImage) localStorage.setItem(imageKey, customImage);
      localStorage.setItem(wallpaperKey, mode);
      wallpaperStatus.textContent = "Wallpaper updated.";
    } catch {
      wallpaperStatus.textContent = "Wallpaper updated for this session. Browser storage is unavailable.";
    }
  }

  wallpaperOptions.addEventListener("change", event => saveWallpaper(event.target.value));
  wallpaperFile.addEventListener("change", () => {
    const file = wallpaperFile.files[0];
    wallpaperFile.value = "";
    if (!file) return;
    const request = ++imageRequest;
    if (!imageType.test(file.type) || file.size > fileLimit) {
      wallpaperStatus.textContent = "Choose a JPEG, PNG or WebP image up to 1 MB.";
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const image = new Image();
      image.src = reader.result;
      image.decode().then(() => {
        if (request !== imageRequest) return;
        customImage = reader.result;
        byId("desk-custom-option").hidden = false;
        saveWallpaper("custom", true);
      }).catch(showImageError);
    });
    function showImageError() {
      if (request === imageRequest) wallpaperStatus.textContent = "This image could not be opened.";
    }
    reader.addEventListener("error", showImageError);
    reader.readAsDataURL(file);
  });

  const address = byId("desk-address");
  const browserStatus = byId("desk-browser-status");
  const external = byId("desk-browser-external");
  const reader = byId("desk-reader");
  const readerTags = new Set("A BLOCKQUOTE BR CODE DD DETAILS DIV DL DT EM H1 H2 H3 H4 H5 H6 HR LI OL P PRE SPAN STRONG SUMMARY TABLE TBODY TD TH THEAD TR UL".split(" "));
  let navigation = null;

  function isReadable(url) {
    return url.origin === location.origin && /^\/(?:docs(?:\/[a-z0-9-]+)?|developers)\/?$/.test(url.pathname);
  }

  function copyReaderNode(node, base) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
    if (!readerTags.has(node.tagName)) return document.createDocumentFragment();
    const copy = document.createElement(node.tagName.toLowerCase());
    if (node.tagName === "A" && node.hasAttribute("href")) {
      try {
        const url = new URL(node.getAttribute("href"), base);
        if ((url.protocol === "https:" || url.origin === location.origin) && !url.username && !url.password) {
          copy.href = url.href;
          copy.target = "_blank";
          copy.rel = "noopener noreferrer";
          if (isReadable(url) && !url.hash) copy.addEventListener("click", event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            navigate(url.href);
          });
        }
      } catch {
        // Keep the label for an invalid link.
      }
    }
    for (const child of node.childNodes) copy.append(copyReaderNode(child, base));
    return copy;
  }

  async function navigate(raw) {
    if (navigation) navigation.abort();
    const request = new AbortController();
    navigation = request;
    reader.replaceChildren();
    external.hidden = true;
    external.removeAttribute("href");
    let url;
    try {
      const input = raw.trim();
      if (!input) throw new Error();
      url = new URL(input.startsWith("/") || /^[a-z][a-z\d+.-]*:/i.test(input) ? input : "https://" + input, location.origin);
      if ((url.protocol !== "https:" && url.origin !== location.origin) || url.username || url.password) throw new Error();
    } catch {
      browserStatus.textContent = "Enter a valid HTTPS address or a NOSHASHI docs path.";
      return;
    }
    if (isReadable(url) && !url.pathname.endsWith("/")) url.pathname += "/";
    address.value = url.href;
    external.href = url.href;
    external.hidden = false;
    if (!isReadable(url)) {
      browserStatus.textContent = "Select Open full page to visit this address in a new tab.";
      return;
    }
    browserStatus.textContent = "Loading documentation…";
    try {
      const response = await fetch(url.href, { signal: request.signal, credentials: "omit", redirect: "error" });
      if (!response.ok) throw new Error();
      const html = document.createElement("template");
      html.innerHTML = await response.text();
      if (request.signal.aborted) return;
      const content = html.content.querySelector("main");
      if (!content) throw new Error();
      for (const node of content.childNodes) reader.append(copyReaderNode(node, url.href));
      browserStatus.textContent = "";
    } catch {
      if (!request.signal.aborted) browserStatus.textContent = "This page could not be loaded in the reader. You can still open the full page.";
    }
  }

  byId("desk-address-form").addEventListener("submit", event => {
    event.preventDefault();
    navigate(address.value);
  });
  for (const bookmark of desktop.querySelectorAll("[data-bookmark]")) {
    bookmark.addEventListener("click", () => navigate(bookmark.dataset.bookmark));
  }
})();
