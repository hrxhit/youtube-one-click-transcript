// content.js — Runs in ISOLATED world (handles UI injection + synchronous-gesture clipboard copy)
(() => {
  "use strict";

  const BUTTON_ID = "my-yt-transcript-button";
  const PANEL_ID = "my-yt-transcript-panel";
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

  function injectButton() {
    if (!isWatchPage()) return;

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

  let injectScheduled = false;
  function scheduleInject() {
    if (injectScheduled) return;
    injectScheduled = true;
    requestAnimationFrame(() => {
      injectScheduled = false;
      injectButton();
    });
  }

  const observer = new MutationObserver(() => {
    if (isWatchPage()) scheduleInject();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  setInterval(injectButton, 1000);
  injectButton();

  document.addEventListener("yt-navigate-finish", () => {
    setTimeout(injectButton, 150);
    setTimeout(injectButton, 600);
  });
  document.addEventListener("yt-page-data-updated", () => {
    setTimeout(injectButton, 150);
  });
})();
