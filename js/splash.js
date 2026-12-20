export const INTRO_PREF_KEY = "neeky-home-designer-intro";
export const SPLASH_VIDEO = "assets/neeky-splashscreen-intro-v3.mp4";
export const SPLASH_VIDEO_WEBM = "assets/neeky-splashscreen-intro-v3.webm";
export const SPLASH_POSTER = "assets/v3-kf3-dusk-complete.jpg";

export const SPLASH_ACTIONS = [
  { id: "start-wizard", label: "Start Wizard" },
  { id: "import-plans", label: "Import Plans" },
  { id: "import-recent", label: "Import Recent Project" },
  { id: "continue", label: "Continue" },
  { id: "reset", label: "Reset" },
  { id: "settings", label: "Settings" },
];

export function parseSplashQuery(search = "") {
  const raw = String(search || "");
  const q = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const splash = q.get("splash");
  if (splash === "1" || splash === "true") return "force";
  if (splash === "0" || splash === "false") return "skip";
  if (splash === "pref") return "pref";
  return "default";
}

export function readIntroPref(storage) {
  if (!storage) return { skip: false };
  try {
    const raw = storage.getItem(INTRO_PREF_KEY);
    if (!raw) return { skip: false };
    const data = JSON.parse(raw);
    return { skip: data?.skip === true };
  } catch {
    return { skip: false };
  }
}

export function writeIntroPref(storage, pref) {
  if (!storage) return;
  try {
    storage.setItem(INTRO_PREF_KEY, JSON.stringify({ skip: pref?.skip === true }));
  } catch {
    /* ignore quota and private-mode failures */
  }
}

export function shouldShowSplash({ search = "", storage, webdriver = false } = {}) {
  const mode = parseSplashQuery(search);
  if (mode === "force") return true;
  if (mode === "skip") return false;
  if (webdriver && mode !== "pref") return false;
  if (readIntroPref(storage).skip) return false;
  return true;
}

export function splashAssetUrls(input = {}) {
  return {
    video: input.videoSrc || input.video || SPLASH_VIDEO,
    videoWebm: input.videoWebmSrc || input.videoWebm || SPLASH_VIDEO_WEBM,
    poster: input.posterDataUri || input.posterSrc || input.poster || SPLASH_POSTER,
  };
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

export function splashHtml({ video, videoWebm, poster } = splashAssetUrls()) {
  const videoSrc = escapeAttr(video);
  const webmSrc = escapeAttr(videoWebm || SPLASH_VIDEO_WEBM);
  const posterSrc = escapeAttr(poster);
  return `
  <div id="neeky-splash" class="neeky-splash" role="dialog" aria-modal="true" aria-labelledby="splash-title" aria-describedby="splash-skip-hint">
    <video id="splash-video" poster="${posterSrc}" muted playsinline preload="auto" aria-hidden="true">
      <source src="${webmSrc}" type="video/webm">
      <source src="${videoSrc}" type="video/mp4">
    </video>
    <img class="splash-poster" src="${posterSrc}" alt="" aria-hidden="true">
    <div class="splash-shade" aria-hidden="true"></div>
    <button class="splash-pill splash-sound" id="splash-sound" type="button" aria-pressed="false" aria-label="Turn sound on">
      <svg class="ico-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>
      <svg class="ico-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>
      <span id="splash-sound-label">Sound Off</span>
    </button>
    <button class="splash-pill splash-skip" id="splash-skip" type="button">Click anywhere to skip</button>
    <p id="splash-skip-hint" class="splash-sr">Press Escape, Enter, or Space to skip the intro.</p>
    <section class="splash-panel" id="splash-panel" aria-labelledby="splash-title" aria-hidden="true">
      <div class="splash-brand">
        <svg viewBox="0 0 32 32" role="img" aria-label="Neeky house mark">
          <rect width="32" height="32" rx="7" fill="#f3efe6"/>
          <path fill="#1c1917" d="M5.5 15.4 16 6.2l10.5 9.2V26.5H5.5z"/>
          <rect x="13.5" y="18.5" width="5" height="8" fill="#2f5d50"/>
        </svg>
        <div>
          <h1 id="splash-title">Neeky Home Designer</h1>
          <p class="splash-tag">...a plant in every corner</p>
        </div>
      </div>
      <p class="splash-prompt" id="splash-prompt">What would you like to do?</p>
      <div class="splash-actions" role="group" aria-labelledby="splash-prompt">
        <button class="splash-btn primary" type="button" data-splash="start-wizard" tabindex="-1">Start Wizard</button>
        <button class="splash-btn" type="button" data-splash="import-plans" tabindex="-1">Import Plans</button>
        <button class="splash-btn" type="button" data-splash="import-recent" tabindex="-1">Import Recent Project</button>
        <button class="splash-btn" type="button" data-splash="continue" tabindex="-1">Continue</button>
        <button class="splash-btn" type="button" data-splash="reset" tabindex="-1">Reset</button>
        <button class="splash-btn" type="button" data-splash="settings" tabindex="-1">Settings</button>
      </div>
      <label class="splash-pref">
        <input id="splash-skip-startup" type="checkbox">
        Don't show intro on startup
      </label>
      <button class="splash-replay" id="splash-replay" type="button" tabindex="-1">Replay intro</button>
      <p class="splash-status" id="splash-status" role="status" aria-live="polite"></p>
    </section>
  </div>`;
}

export function mountSplash(host, options = {}) {
  if (!host) return null;
  const assets = splashAssetUrls(options.assets);
  host.insertAdjacentHTML("beforeend", splashHtml(assets));
  const stage = host.querySelector("#neeky-splash");
  const video = stage.querySelector("#splash-video");
  const panel = stage.querySelector("#splash-panel");
  const soundBtn = stage.querySelector("#splash-sound");
  const soundLabel = stage.querySelector("#splash-sound-label");
  const skipBtn = stage.querySelector("#splash-skip");
  const replayBtn = stage.querySelector("#splash-replay");
  const prefBox = stage.querySelector("#splash-skip-startup");
  const status = stage.querySelector("#splash-status");
  const actionBtns = [...stage.querySelectorAll("[data-splash]")];
  const reduceMotion = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  let done = false;
  let closed = false;
  let failTimer = 0;

  prefBox.checked = readIntroPref(options.storage).skip;

  function setMenuInteractive(on) {
    panel.setAttribute("aria-hidden", on ? "false" : "true");
    actionBtns.concat([replayBtn]).forEach((btn) => {
      btn.tabIndex = on ? 0 : -1;
    });
    prefBox.tabIndex = on ? 0 : -1;
  }

  function showMenu() {
    if (done || closed) return;
    done = true;
    stage.classList.add("done");
    setMenuInteractive(true);
    skipBtn.hidden = true;
    setTimeout(() => {
      if (done && !closed) actionBtns[0]?.focus({ preventScroll: true });
    }, 40);
  }

  function finish() {
    clearTimeout(failTimer);
    try {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.max(0, video.duration - 0.05);
      }
    } catch {
      /* seeking can fail before metadata */
    }
    video.pause();
    stage.classList.add("ended");
    showMenu();
  }

  function fallbackIfNoMedia() {
    if (done || closed) return;
    if (video.readyState >= 2) return;
    stage.classList.add("fallback");
    finish();
  }

  function skip() {
    if (!done) finish();
  }

  function play() {
    const pending = video.play();
    if (pending && pending.catch) pending.catch(() => {});
  }

  function setSound(on) {
    soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
    soundBtn.setAttribute("aria-label", on ? "Turn sound off" : "Turn sound on");
    soundLabel.textContent = on ? "Sound On" : "Sound Off";
    video.muted = !on;
    if (on && !done && video.paused) play();
  }

  function persistPref() {
    writeIntroPref(options.storage, { skip: prefBox.checked });
  }

  function setStatus(text) {
    status.textContent = text || "";
  }

  function close() {
    if (closed) return;
    persistPref();
    closed = true;
    clearTimeout(failTimer);
    video.pause();
    stage.remove();
    options.onClose?.();
  }

  function replay() {
    if (closed) return;
    done = false;
    stage.classList.remove("done", "ended", "fallback");
    setMenuInteractive(false);
    skipBtn.hidden = false;
    setStatus("");
    try {
      video.currentTime = 0;
    } catch {
      /* ignore */
    }
    if (reduceMotion || stage.classList.contains("fallback") || video.error) {
      stage.classList.add("ended", "fallback");
      finish();
      return;
    }
    play();
    failTimer = setTimeout(fallbackIfNoMedia, 2200);
  }

  video.muted = true;
  video.addEventListener("ended", () => {
    stage.classList.add("ended");
    showMenu();
  });
  video.addEventListener("error", () => {
    stage.classList.add("fallback");
    finish();
  });
  video.querySelectorAll("source").forEach((source) => {
    source.addEventListener("error", () => {
      if (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) fallbackIfNoMedia();
    });
  });

  stage.addEventListener("click", (e) => {
    if (e.target.closest(".splash-sound, .splash-panel, .splash-skip, .splash-status")) return;
    skip();
  });
  skipBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    skip();
  });
  soundBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setSound(soundBtn.getAttribute("aria-pressed") !== "true");
  });
  prefBox.addEventListener("change", persistPref);
  replayBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    replay();
  });
  actionBtns.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      persistPref();
      options.onAction?.(btn.dataset.splash, { close, setStatus, replay });
    });
  });

  setMenuInteractive(false);
  if (reduceMotion) {
    stage.classList.add("ended", "fallback");
    finish();
  } else {
    play();
    failTimer = setTimeout(fallbackIfNoMedia, 2200);
  }

  return {
    skip,
    finish,
    replay,
    close,
    setStatus,
    isDone: () => done,
    isOpen: () => !closed,
    onKey(e) {
      if (closed || e.type !== "keydown") return false;
      if (!done) {
        if (e.key === "Escape" || e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
          if (e.target === soundBtn && (e.key === " " || e.key === "Enter")) return false;
          if (e.target === skipBtn && (e.key === " " || e.key === "Enter")) return false;
          e.preventDefault();
          skip();
          return true;
        }
        if (e.key === "Tab") return false;
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        persistPref();
        options.onAction?.("continue", { close, setStatus, replay });
        return true;
      }
      return false;
    },
  };
}
