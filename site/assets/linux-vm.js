const byId = id => document.getElementById(id);
const start = byId("vm-start");
const reset = byId("vm-reset");
const stop = byId("vm-stop");
const screen = byId("vm-screen");
const textDisplay = byId("vm-text");
const intro = byId("vm-intro");
const status = byId("vm-status");
const workspace = byId("vm-workspace");
const fullscreen = byId("vm-fullscreen");
const capture = byId("vm-capture");
const assets = "/assets/linux-vm/";
let guest;
let generation = 0;
let bootTimeout;
let bootMenu;

function showState(state, message) {
  status.textContent = message;
  start.disabled = state !== "off";
  reset.disabled = state !== "ready";
  capture.hidden = state !== "ready" || !screen.requestPointerLock;
  fullscreen.hidden = !document.fullscreenEnabled || state === "off";
  stop.disabled = state === "off" || state === "stopping";
  screen.hidden = state === "off";
  intro.hidden = state !== "off";
}

async function shutDown(message = "Powered off") {
  generation++;
  clearTimeout(bootTimeout);
  bootMenu?.disconnect();
  if (document.pointerLockElement === screen) document.exitPointerLock();
  const previous = guest;
  guest = undefined;
  showState("stopping", "Shutting down…");
  try {
    await previous?.destroy();
  } finally {
    textDisplay.replaceChildren();
    showState("off", message);
    start.focus();
  }
}

async function boot() {
  const session = ++generation;
  showState("loading", "Loading Linux image…");
  bootTimeout = setTimeout(() => {
    if (generation === session) void shutDown("Boot timed out. Try again.");
  }, 90_000);
  try {
    const { V86 } = await import(assets + "libv86.mjs");
    if (session !== generation) return;
    guest = new V86({
      wasm_path: assets + "v86.wasm",
      bios: { url: assets + "seabios.bin" },
      vga_bios: { url: assets + "vgabios.bin" },
      cdrom: { url: assets + "tinycore.iso" },
      boot_order: 0x123,
      memory_size: 256 * 1024 * 1024,
      vga_memory_size: 8 * 1024 * 1024,
      screen_container: screen,
      disable_speaker: true,
      autostart: true,
    });
    guest.add_listener("download-error", () => {
      if (session === generation) void shutDown("Linux files could not be loaded. Try again.");
    });
    guest.add_listener("emulator-ready", () => {
      if (session !== generation) return;
      guest.keyboard_set_enabled(document.activeElement === screen);
      guest.mouse_set_enabled(document.activeElement === screen);
      showState("ready", "Starting Linux…");
      // The pinned ISO normally waits a minute at its default boot menu.
      bootMenu = new MutationObserver(() => {
        if (!textDisplay.textContent.includes("BIOS default device boot")) return;
        bootMenu.disconnect();
        guest.keyboard_send_scancodes([0x1c, 0x9c]); // Enter, press and release.
      });
      bootMenu.observe(textDisplay, { childList: true, subtree: true, characterData: true });
    });
    guest.add_listener("screen-set-size", ([width, height, depth]) => {
      if (session !== generation || !depth || width < 640 || height < 480) return;
      clearTimeout(bootTimeout);
      showState("ready", "Linux display active");
    });
  } catch {
    if (session === generation) await shutDown("Linux could not start in this browser.");
  }
}

start.addEventListener("click", boot);
stop.addEventListener("click", () => { void shutDown(); });
reset.addEventListener("click", async () => {
  await shutDown();
  await boot();
});
screen.addEventListener("pointerdown", () => screen.focus());
screen.addEventListener("focus", () => {
  guest?.keyboard_set_enabled(true);
  guest?.mouse_set_enabled(true);
});
screen.addEventListener("blur", () => {
  guest?.keyboard_set_enabled(false);
  guest?.mouse_set_enabled(false);
});

fullscreen.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement === workspace) await document.exitFullscreen();
    else await workspace.requestFullscreen();
  } catch {
    // The desktop remains usable when the browser declines fullscreen.
  }
});
document.addEventListener("fullscreenchange", () => {
  fullscreen.textContent = document.fullscreenElement === workspace ? "Exit full screen" : "Full screen";
});

capture.addEventListener("click", () => {
  screen.focus();
  Promise.resolve(screen.requestPointerLock()).catch(() => {
    status.textContent = "Mouse capture unavailable. You can still use the display.";
  });
});
document.addEventListener("pointerlockchange", () => {
  capture.textContent = document.pointerLockElement === screen ? "Mouse captured · Esc to release" : "Capture mouse";
});
