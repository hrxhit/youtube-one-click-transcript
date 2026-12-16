// content.js — Runs in ISOLATED world (handles UI injection + synchronous-gesture clipboard copy)
(() => {
  "use strict";

  const BUTTON_ID = "my-yt-transcript-button";
  const PANEL_ID = "my-yt-transcript-panel";
  const SETTINGS_DEFAULTS = {
    showTranscriptButton: true,
    showSpeedControl: true,
  };
  let featureSettings = { ...SETTINGS_DEFAULTS };
  let settingsLoaded = false;
  let reqCounter = 0;
  let isBusy = false;
  let resetTimer = null;

  function getVideoId() {
    const u = new URL(window.location.href);
    if (u.searchParams.get("v")) return u.searchParams.get("v");
    const m = u.pathname.match(/^\/(?:live|shorts|embed)\/([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : null;
  }

  function isWatchPage() {
    return (
      window.location.pathname.startsWith("/watch") ||
      window.location.pathname.startsWith("/live/")
    );
  }

  function isPlayerPage() {
    return isWatchPage() || window.location.pathname.startsWith("/embed/");
  }

  // =========================================================
  // 1. FETCH TRANSCRIPT VIA MAIN WORLD BRIDGE
  // =========================================================
  function fetchTranscriptFromMainWorld(videoId) {
    return new Promise((resolve, reject) => {
      const requestId = `req_${Date.now()}_${++reqCounter}`;
      let done = false;

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        window.removeEventListener("YT_TRANSCRIPT_RESULT", onResult);
        reject(new Error("Transcript request timed out."));
      }, 15000);

      function onResult(e) {
        let data;
        try {
          data = JSON.parse(e.detail);
        } catch {
          return;
        }
        if (!data || data.requestId !== requestId) return;
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener("YT_TRANSCRIPT_RESULT", onResult);

        if (data.ok && data.text) {
          console.log(`[YT Transcript] Fetched ${data.text.length} chars via ${data.source}`);
          resolve(data.text);
        } else {
          reject(new Error(data.error || "Transcript unavailable."));
        }
      }

      window.addEventListener("YT_TRANSCRIPT_RESULT", onResult);
      window.dispatchEvent(
        new CustomEvent("YT_TRANSCRIPT_GET", {
          detail: { requestId, videoId },
        })
      );
    });
  }

  // =========================================================
  // 2. CLIPBOARD HELPERS (SYNCHRONOUS + ASYNC FALLBACKS)
  // =========================================================
  function execCommandCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText =
      "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;";
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }

  async function fallbackCopyText(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {
        console.warn("[YT Transcript] writeText fallback failed:", e);
      }
    }
    try {
      if (execCommandCopy(text)) return true;
    } catch (e) {
      console.warn("[YT Transcript] execCommand fallback failed:", e);
    }
    return false;
  }

  // =========================================================
  // 3. FALLBACK MODAL PANEL (ONLY IF CLIPBOARD API BLOCKED)
  // =========================================================
  function showFallbackPanel(text) {
    const existing = document.getElementById(PANEL_ID);
    if (existing) existing.remove();

    const dark = document.documentElement.hasAttribute("dark");
    const overlay = document.createElement("div");
    overlay.id = PANEL_ID;
    if (dark) overlay.classList.add("yt-transcript-dark");

    const box = document.createElement("div");
    box.className = "my-yt-transcript-box";

    const header = document.createElement("div");
    header.className = "my-yt-transcript-header";

    const title = document.createElement("span");
    title.textContent = "Transcript";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "✕";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.addEventListener("click", () => overlay.remove());

    header.append(title, closeBtn);

    const ta = document.createElement("textarea");
    ta.id = "my-yt-transcript-text";
    ta.readOnly = true;
    ta.value = text;

    const copyBtn = document.createElement("button");
    copyBtn.id = "my-yt-copy";
    copyBtn.type = "button";
    copyBtn.textContent = "Copy Transcript";
    copyBtn.addEventListener("click", async () => {
      // Synchronous inside this click handler -> always works even on strict Wayland
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          copied = true;
        }
      } catch {}
      if (!copied) copied = execCommandCopy(text);

      if (copied) {
        copyBtn.textContent = "✓ Copied!";
        toast("✓ Transcript copied! (" + text.length + " chars)");
        setTimeout(() => overlay.remove(), 600);
      } else {
        ta.focus();
        ta.select();
        toast("Press Ctrl+C to copy", true);
      }
    });

    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) overlay.remove();
    });

    box.append(header, ta, copyBtn);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    ta.focus();
    ta.select();
  }

  // =========================================================
  // 4. TOAST NOTIFICATION
  // =========================================================
  function toast(msg, isError = false) {
    const old = document.getElementById("yt-transcript-toast");
    if (old) old.remove();

    const el = document.createElement("div");
    el.id = "yt-transcript-toast";
    el.textContent = msg;
    el.style.cssText = `
      position:fixed; bottom:24px; left:50%; transform:translateX(-50%);
      background:${isError ? "#c00" : "#2ba640"}; color:#fff;
      padding:10px 24px; border-radius:8px; font-size:14px; font-weight:500;
      z-index:9999999; box-shadow:0 4px 12px rgba(0,0,0,0.3);
      transition:opacity 0.3s; font-family:Roboto, Arial, sans-serif;
    `;
    document.body.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 300);
    }, 3000);
  }

  // =========================================================
  // 5. BUTTON STATE HELPERS
  // =========================================================
  function applyDefaultButtonStyle(btn) {
    const dark = document.documentElement.hasAttribute("dark");
    btn.style.cssText = `
      border:1px solid ${dark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.1)"};
      border-radius:18px; padding:0 14px; height:36px; margin-right:8px;
      cursor:pointer; font-size:14px; font-weight:500;
      background:${dark ? "#272727" : "#f2f2f2"};
      color:${dark ? "#fff" : "#0f0f0f"};
      white-space:nowrap; display:inline-flex; align-items:center;
      justify-content:center; flex-shrink:0;
      transition:background 0.2s, color 0.2s;
    `;
  }

  function resetBtn(btn) {
    if (!btn) return;
    btn.textContent = "📜 Transcript";
    btn.disabled = false;
    applyDefaultButtonStyle(btn);
  }

  // =========================================================
  // 6. MAIN CLICK HANDLER
  // =========================================================
  async function handleClick(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    const btn = document.getElementById(BUTTON_ID);
    if (!btn || isBusy) return;

    const videoId = getVideoId();
    if (!videoId) {
      toast("Video ID nahi mila.", true);
      return;
    }

    isBusy = true;
    clearTimeout(resetTimer);

    // Kick off transcript fetch synchronously inside the click handler
    const transcriptPromise = fetchTranscriptFromMainWorld(videoId);

    // CRITICAL FOR BRAVE / LINUX WAYLAND:
    // Initiate navigator.clipboard.write() synchronously during the click event
    // with a Promise<Blob> so Ozone/Wayland preserves user activation across async fetch!
    let syncClipboardPromise = null;
    if (navigator.clipboard?.write && typeof ClipboardItem === "function") {
      try {
        const blobPromise = transcriptPromise.then(
          (text) => new Blob([text], { type: "text/plain" })
        );
        syncClipboardPromise = navigator.clipboard.write([
          new ClipboardItem({ "text/plain": blobPromise }),
        ]);
      } catch (clipErr) {
        console.warn("[YT Transcript] Sync ClipboardItem init failed:", clipErr);
        syncClipboardPromise = null;
      }
    }

    btn.textContent = "⏳ Fetching...";
    btn.disabled = true;

    try {
      const text = await transcriptPromise;
      btn.textContent = "⏳ Copying...";

      let copied = false;
      if (syncClipboardPromise) {
        try {
          await syncClipboardPromise;
          copied = true;
        } catch (clipErr) {
          console.warn("[YT Transcript] Sync ClipboardItem write rejected:", clipErr);
        }
      }

      if (!copied) {
        copied = await fallbackCopyText(text);
      }

      if (copied) {
        btn.textContent = "✓ Copied!";
        btn.style.background = "#2ba640";
        btn.style.color = "#fff";
        toast("✓ Transcript copied! (" + text.length + " chars)");
      } else {
        btn.textContent = "📄 Opened";
        showFallbackPanel(text);
        toast("Click 'Copy Transcript' to copy", true);
      }

      resetTimer = setTimeout(() => resetBtn(btn), 2000);
    } catch (err) {
      console.error("[YT Transcript]", err);
      // Prevent unhandled rejection warning on syncClipboardPromise if transcriptPromise rejected
      if (syncClipboardPromise) syncClipboardPromise.catch(() => {});

      btn.textContent = "❌ Failed";
      btn.style.background = "#c00";
      btn.style.color = "#fff";
      toast(err?.message || "Failed to fetch transcript.", true);
      resetTimer = setTimeout(() => resetBtn(btn), 2500);
    } finally {
      isBusy = false;
    }
  }

  // =========================================================
  // 7. BUTTON INJECTION (VISIBLE TARGET ONLY)
  // =========================================================
  function isVisibleElement(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  function findVisibleTarget() {
    const selectors = [
      "ytd-watch-metadata #top-level-buttons-computed",
      "#actions #top-level-buttons-computed",
      "#top-level-buttons-computed",
      "ytd-watch-metadata #actions-inner",
      "#owner",
    ];
    for (const sel of selectors) {
      const candidates = document.querySelectorAll(sel);
      for (const el of candidates) {
        if (isVisibleElement(el)) return el;
      }
    }
    return null;
  }

  function removeTranscriptButton() {
    clearTimeout(resetTimer);
    resetTimer = null;
    isBusy = false;
    document.getElementById(BUTTON_ID)?.remove();
  }

  function injectButton() {
    if (!featureSettings.showTranscriptButton || !isWatchPage()) {
      removeTranscriptButton();
      return;
    }

    const target = findVisibleTarget();
    if (!target) return;

    const existing = document.getElementById(BUTTON_ID);
    if (existing && isBusy) return;
    if (existing && existing.parentElement === target && isVisibleElement(existing)) {
      return;
    }

    if (existing) existing.remove();

    const btn = document.createElement("button");
    btn.id = BUTTON_ID;
    btn.type = "button";
    btn.textContent = "📜 Transcript";
    applyDefaultButtonStyle(btn);
    btn.addEventListener("click", handleClick);
    target.prepend(btn);
  }

  // =========================================================
  // 8. PLAYER SPEED BUTTON & SCROLLER
  // =========================================================
  const SPEED_BTN_ID = "my-yt-speed-btn";
  const SPEED_POPOVER_ID = "my-yt-speed-popover";
  const SPEED_DEFAULT = 1;
  const SPEED_TOGGLE = 1.5;
  const SPEED_MIN = 0.25;
  const SPEED_MAX = 4;
  const SPEED_STEP = 0.25;
  const SPEED_FINE_STEP = 0.05;
  const SPEED_WHEEL_THRESHOLD = 50;
  const SPEED_PRESETS = [
    4, 3.75, 3.5, 3.25, 3, 2.75, 2.5, 2.25, 2, 1.75, 1.5, 1.25, 1, 0.75, 0.5, 0.25,
  ];

  let boundVideo = null;
  let lastRenderedSpeed = null;
  let speedOpenTimer = null;
  let speedCloseTimer = null;
  let wheelResetTimer = null;
  let wheelAccum = 0;
  let isHoverSpeedBtn = false;
  let isHoverSpeedPopover = false;
  let isDraggingSpeedSlider = false;

  function clampSpeed(rate) {
    const num = Number(rate);
    if (!Number.isFinite(num)) return SPEED_DEFAULT;
    const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, num));
    return Math.round(clamped * 100) / 100;
  }

  function formatSpeed(rate) {
    return `${clampSpeed(rate)}x`;
  }

  function stepSpeedValue(current, dir, fine = false) {
    const cur = clampSpeed(current);
    if (fine) {
      return clampSpeed(cur + dir * SPEED_FINE_STEP);
    }
    const gridIndex = cur / SPEED_STEP;
    const nextStep =
      dir > 0
        ? Math.floor(gridIndex + 1e-6 + 1) * SPEED_STEP
        : Math.ceil(gridIndex - 1e-6 - 1) * SPEED_STEP;
    return clampSpeed(nextStep);
  }

  function getMoviePlayer() {
    return document.getElementById("movie_player");
  }

  function getPlayerVideo(player) {
    if (!player) return null;
    return player.querySelector("video.html5-main-video") || player.querySelector("video");
  }

  function getCurrentSpeed() {
    const video = boundVideo?.isConnected ? boundVideo : getPlayerVideo(getMoviePlayer());
    return video ? clampSpeed(video.playbackRate) : SPEED_DEFAULT;
  }

  function stopPropagationFor(el, events) {
    for (const evt of events) {
      el.addEventListener(evt, (e) => e.stopPropagation());
    }
  }

  function centerPresetItem(listEl, itemEl) {
    if (!listEl || !itemEl) return;
    const targetTop =
      itemEl.offsetTop - listEl.clientHeight / 2 + itemEl.clientHeight / 2;
    listEl.scrollTop = Math.max(0, targetTop);
  }

  function findNearestPresetButton(listEl, rate) {
    if (!listEl) return null;
    const options = listEl.querySelectorAll(".my-yt-speed-option");
    let exact = null;
    let nearest = null;
    let bestDiff = Infinity;

    for (const opt of options) {
      const optRate = Number(opt.dataset.rate);
      const diff = Math.abs(optRate - rate);
      const isMatch = diff < 0.005;
      opt.classList.toggle("is-selected", isMatch);
      if (isMatch) exact = opt;
      if (diff < bestDiff) {
        bestDiff = diff;
        nearest = opt;
      }
    }
    return exact || nearest;
  }

  function updateSpeedUI(rate = getCurrentSpeed(), { recenter = false } = {}) {
    const speed = clampSpeed(rate);
    const speedChanged = lastRenderedSpeed !== speed;
    lastRenderedSpeed = speed;

    const label = formatSpeed(speed);
    const isCustom = Math.abs(speed - SPEED_DEFAULT) > 0.005;

    const btn = document.getElementById(SPEED_BTN_ID);
    if (btn) {
      const pill = btn.querySelector(".my-yt-speed-pill");
      if (pill) pill.textContent = label;
      btn.classList.toggle("is-active", isCustom);
      btn.setAttribute(
        "aria-label",
        `Playback speed ${label}. Click to toggle 1.5x, scroll to adjust.`
      );
    }

    const popover = document.getElementById(SPEED_POPOVER_ID);
    if (!popover) return;

    const readout = popover.querySelector(".my-yt-speed-pop-value");
    if (readout) readout.textContent = label;

    const slider = popover.querySelector(".my-yt-speed-slider");
    if (slider && Math.abs(Number(slider.value) - speed) > 0.001) {
      slider.value = String(speed);
    }

    const listEl = popover.querySelector(".my-yt-speed-list");
    const targetOpt = findNearestPresetButton(listEl, speed);
    if (popover.classList.contains("is-open") && (recenter || speedChanged)) {
      centerPresetItem(listEl, targetOpt);
    }
  }

  function applyPlaybackRate(rate) {
    const speed = clampSpeed(rate);
    const video = boundVideo?.isConnected ? boundVideo : getPlayerVideo(getMoviePlayer());
    if (video && Math.abs(video.playbackRate - speed) > 0.001) {
      video.playbackRate = speed;
    }
    window.dispatchEvent(new CustomEvent("YT_SPEED_SET", { detail: { rate: speed } }));
    updateSpeedUI(speed);
  }

  function positionSpeedPopover() {
    const player = getMoviePlayer();
    const btn = document.getElementById(SPEED_BTN_ID);
    const popover = document.getElementById(SPEED_POPOVER_ID);
    if (!player || !btn || !popover || !popover.classList.contains("is-open")) return;

    const playerRect = player.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (playerRect.width <= 0 || btnRect.width <= 0) return;

    const popW = popover.offsetWidth || 138;
    const popH = popover.offsetHeight || 236;

    let left = btnRect.left - playerRect.left + btnRect.width / 2 - popW / 2;
    left = Math.max(8, Math.min(left, playerRect.width - popW - 8));

    let bottom = playerRect.bottom - btnRect.top + 10;
    const maxBottom = Math.max(10, playerRect.height - popH - 8);
    bottom = Math.min(bottom, maxBottom);

    popover.style.left = `${Math.round(left)}px`;
    popover.style.bottom = `${Math.round(bottom)}px`;
  }

  function cancelSpeedTimers() {
    clearTimeout(speedOpenTimer);
    clearTimeout(speedCloseTimer);
  }

  function closeSpeedPopover() {
    cancelSpeedTimers();
    const btn = document.getElementById(SPEED_BTN_ID);
    const popover = document.getElementById(SPEED_POPOVER_ID);
    if (btn) btn.classList.remove("is-open");
    if (popover) popover.classList.remove("is-open");
  }

  function openSpeedPopoverNow(autoHideMs = 0) {
    clearTimeout(speedOpenTimer);
    clearTimeout(speedCloseTimer);

    const btn = document.getElementById(SPEED_BTN_ID);
    const popover = document.getElementById(SPEED_POPOVER_ID);
    if (!btn || !popover) return;

    const wasOpen = popover.classList.contains("is-open");
    btn.classList.add("is-open");
    popover.classList.add("is-open");
    positionSpeedPopover();
    updateSpeedUI(getCurrentSpeed(), { recenter: !wasOpen });

    if (autoHideMs > 0 && !isHoverSpeedBtn && !isHoverSpeedPopover && !isDraggingSpeedSlider) {
      scheduleCloseSpeedPopover(autoHideMs);
    }
  }

  function openSpeedPopoverDelayed(delayMs = 80) {
    clearTimeout(speedOpenTimer);
    speedOpenTimer = setTimeout(() => openSpeedPopoverNow(), delayMs);
  }

  function scheduleCloseSpeedPopover(delayMs = 180) {
    clearTimeout(speedCloseTimer);
    speedCloseTimer = setTimeout(() => {
      if (isHoverSpeedBtn || isHoverSpeedPopover || isDraggingSpeedSlider) return;
      closeSpeedPopover();
    }, delayMs);
  }

  function handleSpeedWheel(e, fineOverride = false) {
    e.preventDefault();
    e.stopPropagation();

    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= 120;
    if (!dy) return;

    if (dy * wheelAccum < 0) wheelAccum = 0;
    wheelAccum += dy;

    clearTimeout(wheelResetTimer);
    wheelResetTimer = setTimeout(() => {
      wheelAccum = 0;
    }, 220);

    if (Math.abs(wheelAccum) >= SPEED_WHEEL_THRESHOLD) {
      const dir = wheelAccum < 0 ? 1 : -1;
      wheelAccum = 0;
      const next = stepSpeedValue(getCurrentSpeed(), dir, fineOverride || e.shiftKey);
      applyPlaybackRate(next);
    }

    openSpeedPopoverNow(1200);
  }

  function createSpeedButton() {
    const btn = document.createElement("button");
    btn.id = SPEED_BTN_ID;
    btn.type = "button";

    const pill = document.createElement("span");
    pill.className = "my-yt-speed-pill";
    pill.textContent = formatSpeed(getCurrentSpeed());
    btn.appendChild(pill);

    stopPropagationFor(btn, ["mousedown", "pointerdown", "dblclick"]);

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const next =
        Math.abs(getCurrentSpeed() - SPEED_TOGGLE) < 0.01 ? SPEED_DEFAULT : SPEED_TOGGLE;
      applyPlaybackRate(next);
      if (e.detail > 0) btn.blur();
    });

    btn.addEventListener("mouseenter", () => {
      isHoverSpeedBtn = true;
      clearTimeout(speedCloseTimer);
      openSpeedPopoverDelayed(80);
    });

    btn.addEventListener("mouseleave", () => {
      isHoverSpeedBtn = false;
      clearTimeout(speedOpenTimer);
      scheduleCloseSpeedPopover(180);
    });

    btn.addEventListener(
      "wheel",
      (e) => handleSpeedWheel(e, false),
      { passive: false }
    );

    return btn;
  }

  function createSpeedPopover() {
    const popover = document.createElement("div");
    popover.id = SPEED_POPOVER_ID;
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", "Playback speed scroller");

    stopPropagationFor(popover, ["click", "mousedown", "pointerdown", "dblclick"]);

    const header = document.createElement("div");
    header.className = "my-yt-speed-pop-header";

    const title = document.createElement("span");
    title.className = "my-yt-speed-pop-title";
    title.textContent = "Speed";

    const valueEl = document.createElement("span");
    valueEl.className = "my-yt-speed-pop-value";
    valueEl.textContent = formatSpeed(getCurrentSpeed());
    header.append(title, valueEl);

    const listEl = document.createElement("div");
    listEl.className = "my-yt-speed-list";
    listEl.setAttribute("role", "listbox");
    listEl.setAttribute("aria-label", "Speed presets");

    for (const preset of SPEED_PRESETS) {
      const opt = document.createElement("button");
      opt.type = "button";
      opt.className = "my-yt-speed-option";
      opt.dataset.rate = String(preset);

      const labelSpan = document.createElement("span");
      labelSpan.textContent = formatSpeed(preset);
      opt.appendChild(labelSpan);

      if (preset === SPEED_TOGGLE || preset === SPEED_DEFAULT) {
        const tag = document.createElement("span");
        tag.className = "my-yt-speed-option-tag";
        tag.textContent = preset === SPEED_DEFAULT ? "Normal" : "Quick";
        opt.appendChild(tag);
      }

      opt.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        applyPlaybackRate(preset);
        if (e.detail > 0) opt.blur();
      });

      listEl.appendChild(opt);
    }

    const sliderRow = document.createElement("div");
    sliderRow.className = "my-yt-speed-slider-row";

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "my-yt-speed-slider";
    slider.min = String(SPEED_MIN);
    slider.max = String(SPEED_MAX);
    slider.step = String(SPEED_FINE_STEP);
    slider.value = String(getCurrentSpeed());
    slider.setAttribute("aria-label", "Fine playback speed");

    slider.addEventListener("pointerdown", () => {
      isDraggingSpeedSlider = true;
      clearTimeout(speedCloseTimer);
    });
    slider.addEventListener("mousedown", () => {
      isDraggingSpeedSlider = true;
      clearTimeout(speedCloseTimer);
    });
    slider.addEventListener("input", () => {
      applyPlaybackRate(Number(slider.value));
    });
    slider.addEventListener("change", () => {
      slider.blur();
    });
    sliderRow.appendChild(slider);

    const hint = document.createElement("div");
    hint.className = "my-yt-speed-hint";
    hint.textContent = "Click: 1.5x · Scroll: adjust";

    popover.append(header, listEl, sliderRow, hint);

    popover.addEventListener("mouseenter", () => {
      isHoverSpeedPopover = true;
      clearTimeout(speedOpenTimer);
      clearTimeout(speedCloseTimer);
    });

    popover.addEventListener("mouseleave", () => {
      isHoverSpeedPopover = false;
      scheduleCloseSpeedPopover(180);
    });

    popover.addEventListener(
      "wheel",
      (e) => handleSpeedWheel(e, e.target?.classList?.contains("my-yt-speed-slider")),
      { passive: false }
    );

    return popover;
  }

  function onVideoRateChange() {
    updateSpeedUI();
  }

  function bindPlayerVideo(player) {
    const video = getPlayerVideo(player);
    if (!video || video === boundVideo) return;

    if (boundVideo) {
      boundVideo.removeEventListener("ratechange", onVideoRateChange);
    }
    boundVideo = video;
    boundVideo.addEventListener("ratechange", onVideoRateChange);
    updateSpeedUI(video.playbackRate);
  }

  function findSpeedMountTarget(player) {
    const rightControls = player?.querySelector(".ytp-right-controls");
    if (!rightControls) return null;
    const rect = rightControls.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (getComputedStyle(rightControls).display === "none") return null;

    const leftGroup = rightControls.querySelector(":scope > .ytp-right-controls-left");
    if (leftGroup && getComputedStyle(leftGroup).display !== "none") {
      return leftGroup;
    }
    return rightControls;
  }

  function removeSpeedControl() {
    closeSpeedPopover();
    isHoverSpeedBtn = false;
    isHoverSpeedPopover = false;
    isDraggingSpeedSlider = false;
    lastRenderedSpeed = null;
    document.getElementById(SPEED_BTN_ID)?.remove();
    document.getElementById(SPEED_POPOVER_ID)?.remove();
    if (boundVideo) {
      boundVideo.removeEventListener("ratechange", onVideoRateChange);
      boundVideo = null;
    }
  }

  function ensureSpeedControl() {
    if (!featureSettings.showSpeedControl || !isPlayerPage()) {
      removeSpeedControl();
      return;
    }

    const player = getMoviePlayer();
    if (!player) return;

    bindPlayerVideo(player);

    const mountTarget = findSpeedMountTarget(player);
    if (!mountTarget) return;

    const existingBtn = document.getElementById(SPEED_BTN_ID);
    const existingPopover = document.getElementById(SPEED_POPOVER_ID);
    let mounted = false;

    if (!existingBtn || existingBtn.parentElement !== mountTarget) {
      if (existingBtn) existingBtn.remove();
      isHoverSpeedBtn = false;
      mountTarget.prepend(createSpeedButton());
      mounted = true;
    }

    if (!existingPopover || existingPopover.parentElement !== player) {
      if (existingPopover) existingPopover.remove();
      isHoverSpeedPopover = false;
      isDraggingSpeedSlider = false;
      player.appendChild(createSpeedPopover());
      mounted = true;
    }

    if (
      player.classList.contains("ytp-autohide") &&
      !isHoverSpeedBtn &&
      !isHoverSpeedPopover &&
      !isDraggingSpeedSlider
    ) {
      closeSpeedPopover();
    } else if (existingPopover?.classList.contains("is-open")) {
      positionSpeedPopover();
    }

    const currentSpeed = getCurrentSpeed();
    if (mounted || lastRenderedSpeed !== currentSpeed) {
      updateSpeedUI(currentSpeed);
    }
  }

  function endSliderDrag() {
    if (!isDraggingSpeedSlider) return;
    isDraggingSpeedSlider = false;
    if (!isHoverSpeedBtn && !isHoverSpeedPopover) {
      scheduleCloseSpeedPopover(250);
    }
  }

  window.addEventListener("pointerup", endSliderDrag);
  window.addEventListener("mouseup", endSliderDrag);
  window.addEventListener("blur", endSliderDrag);
  window.addEventListener("resize", positionSpeedPopover);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSpeedPopover();
  });

  document.addEventListener("click", (e) => {
    if (!e.target?.closest?.(`#${SPEED_BTN_ID}, #${SPEED_POPOVER_ID}`)) {
      closeSpeedPopover();
    }
  });

  function runInjections() {
    if (!settingsLoaded) return;
    injectButton();
    ensureSpeedControl();
  }

  let injectScheduled = false;
  function scheduleInject() {
    if (!settingsLoaded || injectScheduled) return;
    injectScheduled = true;
    requestAnimationFrame(() => {
      injectScheduled = false;
      runInjections();
    });
  }

  function initSettings() {
    if (!chrome?.storage?.local) {
      settingsLoaded = true;
      runInjections();
      return;
    }

    chrome.storage.local.get(SETTINGS_DEFAULTS, (items) => {
      featureSettings = {
        showTranscriptButton: items?.showTranscriptButton !== false,
        showSpeedControl: items?.showSpeedControl !== false,
      };
      settingsLoaded = true;
      runInjections();
    });

    chrome.storage.onChanged?.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      let changed = false;
      for (const key of Object.keys(SETTINGS_DEFAULTS)) {
        if (changes[key]) {
          featureSettings[key] = changes[key].newValue !== false;
          changed = true;
        }
      }
      if (changed && settingsLoaded) {
        runInjections();
      }
    });
  }

  const observer = new MutationObserver(() => {
    if (isPlayerPage()) scheduleInject();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  setInterval(runInjections, 1000);
  initSettings();

  document.addEventListener("yt-navigate-finish", () => {
    setTimeout(runInjections, 150);
    setTimeout(runInjections, 600);
  });
  document.addEventListener("yt-page-data-updated", () => {
    setTimeout(runInjections, 150);
  });
})();
