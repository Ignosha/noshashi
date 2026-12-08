import { sessionNames, readSession, writeSession, removeSession, encodeSnapshot, decodeSnapshot } from "./linux-vm-sessions.js";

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
let vmState = "off";
let sessionBusy = false;
let storageAvailable = false;
let runningRevision;
const nameInput = byId("vm-session-name");
const saved = byId("vm-session-list");
const save = byId("vm-save");
const resume = byId("vm-resume");
const remove = byId("vm-delete");
const sessionStatus = byId("vm-session-status");

function syncControls() {
  const selected = storageAvailable && !sessionBusy && saved.value !== "";
  start.disabled = sessionBusy || vmState !== "off";
  reset.disabled = sessionBusy || vmState !== "ready";
  stop.disabled = sessionBusy || vmState === "off" || vmState === "stopping";
  saved.disabled = !storageAvailable || sessionBusy;
  save.disabled = !storageAvailable || sessionBusy || vmState !== "ready" || !nameInput.value.trim();
  resume.disabled = !selected || vmState !== "off";
  remove.disabled = !selected;
}

async function refreshSessions(select = saved.value) {
  const names = await sessionNames();
  saved.replaceChildren(new Option("Choose a session", ""), ...names.map(name => new Option(name, name)));
  saved.value = names.includes(select) ? select : "";
  storageAvailable = true;
  syncControls();
}

async function sessionAction(action, onFailure) {
  sessionBusy = true;
  syncControls();
  try {
    await action();
  } catch {
    sessionStatus.textContent = onFailure;
  } finally {
    sessionBusy = false;
    syncControls();
  }
}

function showState(state, message) {
  status.textContent = message;
  vmState = state;
  capture.hidden = state !== "ready" || !screen.requestPointerLock;
  fullscreen.hidden = !document.fullscreenEnabled || state === "off";
  screen.hidden = state === "off";
  intro.hidden = state !== "off";
  syncControls();
}

async function shutDown(message = "Powered off") {
  generation++;
  clearTimeout(bootTimeout);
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

async function boot(snapshot) {
  const session = ++generation;
  showState("loading", snapshot ? "Restoring Linux session…" : "Loading Linux image…");
  bootTimeout = setTimeout(() => {
    if (generation === session) void shutDown("Boot timed out. Try again.");
  }, 90_000);
  try {
    const [{ V86 }, version] = await Promise.all([
      import(assets + "libv86.mjs"),
      fetch(assets + "guest-version.json", { cache: "no-cache" }).then(response => {
        if (!response.ok) throw new Error("Guest version unavailable");
        return response.json();
      }),
    ]);
    if (session !== generation) return;
    if (snapshot && snapshot.revision !== version.revision) {
      await shutDown("Powered off");
      sessionStatus.textContent = "This save is from a different Linux build. You can keep it or start a fresh session.";
      return;
    }
    runningRevision = version.revision;
    guest = new V86({
      wasm_path: assets + "v86.wasm",
      bios: { url: assets + "seabios.bin" },
      vga_bios: { url: assets + "vgabios.bin" },
      cdrom: { url: assets + "tinycore.iso" },
      bzimage: { url: assets + "vmlinuz" },
      initrd: { url: assets + "noshashi-initrd.gz" },
      cmdline: "loglevel=3 cde host=noshashi",
      memory_size: 256 * 1024 * 1024,
      vga_memory_size: 8 * 1024 * 1024,
      screen_container: screen,
      disable_speaker: true,
      autostart: true,
      ...(snapshot ? { initial_state: { buffer: snapshot.bytes } } : {}),
    });
    guest.add_listener("download-error", () => {
      if (session === generation) void shutDown("Linux files could not be loaded. Try again.");
    });
    guest.add_listener("emulator-ready", () => {
      if (session !== generation) return;
      guest.keyboard_set_enabled(document.activeElement === screen);
      guest.mouse_set_enabled(document.activeElement === screen);
      if (snapshot) {
        clearTimeout(bootTimeout);
        showState("ready", "Linux session resumed");
      } else if (vmState !== "ready") showState("loading", "Starting Linux…");
    });
    guest.add_listener("screen-set-size", ([width, height, depth]) => {
      if (session !== generation || !depth || width < 640 || height < 480) return;
      clearTimeout(bootTimeout);
      showState("ready", snapshot ? "Linux session resumed" : "Linux display active");
    });
  } catch {
    if (session === generation) await shutDown("Linux could not start in this browser.");
  }
}

start.addEventListener("click", () => void boot());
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

nameInput.addEventListener("input", syncControls);
saved.addEventListener("change", () => {
  nameInput.value = saved.value;
  syncControls();
});
save.addEventListener("click", () => {
  const name = nameInput.value.trim();
  const machine = guest;
  if (!machine || !name || vmState !== "ready") return;
  void sessionAction(async () => {
    sessionStatus.textContent = "Saving Linux session…";
    await machine.stop();
    try {
      const snapshot = await encodeSnapshot(await machine.save_state());
      await writeSession({ name, revision: runningRevision, ...snapshot });
      await refreshSessions(name);
      sessionStatus.textContent = "Saved in this browser.";
    } finally {
      await machine.run();
    }
  }, "Could not save. Check available browser storage and try again.");
});
resume.addEventListener("click", () => {
  if (vmState !== "off" || !saved.value) return;
  void sessionAction(async () => {
    const snapshot = await readSession(saved.value);
    if (!snapshot) {
      await refreshSessions();
      sessionStatus.textContent = "That save is unavailable.";
      return;
    }
    sessionStatus.textContent = "";
    await boot({ ...snapshot, bytes: await decodeSnapshot(snapshot) });
  }, "Could not read that saved session.");
});
remove.addEventListener("click", () => {
  const name = saved.value;
  if (!name || !window.confirm("Delete the saved session “" + name + "”?")) return;
  void sessionAction(async () => {
    await removeSession(name);
    await refreshSessions("");
    if (nameInput.value === name) nameInput.value = "";
    sessionStatus.textContent = "Saved session deleted.";
  }, "Could not delete that saved session.");
});
refreshSessions().catch(() => {
  sessionStatus.textContent = "This browser does not allow local session storage.";
});
