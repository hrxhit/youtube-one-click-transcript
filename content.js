// ==UserScript==
// @name         YouTube Native Transcript Button (Fixed)
// @namespace    http://tampermonkey.net/
// @version      5.0
// @match        https://www.youtube.com/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(() => {
  "use strict";

  const BUTTON_ID = "my-yt-transcript-button";
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // =========================================================
  // 1. FIND NATIVE TRANSCRIPT BUTTON
  // =========================================================
  function findNativeTranscriptButton() {
    return (
      document.querySelector("#description ytd-video-description-transcript-section-renderer button") ||
      document.querySelector("ytd-video-description-transcript-section-renderer button") ||
      document.querySelector('button[aria-label*="transcript" i]') ||
      document.querySelector('button[aria-label*="Transcript" i]')
    );
  }

  // =========================================================
  // 2. FIND TRANSCRIPT PANEL
  // =========================================================
  function findTranscriptPanel() {
    return (
      document.querySelector('[target-id="engagement-panel-searchable-transcript"]') ||
      document.querySelector("ytd-transcript-search-panel-renderer") ||
      document.querySelector("ytd-transcript-renderer")
    );
  }

  // =========================================================
  // 3. OPEN TRANSCRIPT
  // =========================================================
  async function openTranscript() {
    const existing = findTranscriptPanel();
    if (existing && existing.getAttribute("visibility") === "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED") {
      return;
    }

    let nativeButton = findNativeTranscriptButton();

    // Agar button DOM me nahi dikh raha toh description expand karo
    if (!nativeButton) {
      const expandBtn =
        document.querySelector("#description-inline-expander") ||
        document.querySelector("tp-yt-paper-button#expand") ||
        document.querySelector("#expand.ytd-text-inline-expander");
      if (expandBtn) {
        expandBtn.click();
        await sleep(300);
      }
    }

    for (let i = 0; i < 20; i++) {
      nativeButton = findNativeTranscriptButton();
      if (nativeButton) {
        nativeButton.click();
        return;
      }
      await sleep(250);
    }

    const hiddenPanel = document.querySelector('[target-id="engagement-panel-searchable-transcript"]');
    if (hiddenPanel) {
      hiddenPanel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
      return;
    }

    throw new Error("Transcript button nahi mila (kya is video me captions hain?)");
  }

  // =========================================================
  // 4. WAIT FOR PANEL & TEXT
  // =========================================================
  function waitForTranscriptPanel(timeout = 10000) {
    return new Promise((resolve, reject) => {
      const existing = findTranscriptPanel();
      if (existing) return resolve(existing);

      const observer = new MutationObserver(() => {
        const panel = findTranscriptPanel();
        if (panel) {
          observer.disconnect();
          resolve(panel);
        }
      });

      observer.observe(document.body, { childList: true, subtree: true });

      setTimeout(() => {
        observer.disconnect();
        reject(new Error("Transcript panel open nahi hua."));
      }, timeout);
    });
  }

  function getTranscriptText(panel) {
    const segments = [...panel.querySelectorAll(".segment-text, ytd-transcript-segment-renderer")];

    if (segments.length > 0) {
      const text = segments
        .map((s) => (s.textContent || "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join(" ");
      if (text.length > 20) return text;
    }

    const fallback = (panel.innerText || "").replace(/\s+/g, " ").trim();
    return fallback.length > 20 ? fallback : "";
  }

  function waitForTranscriptText(panel, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const interval = setInterval(() => {
        const text = getTranscriptText(panel);
        if (text) {
          clearInterval(interval);
          resolve(text);
          return;
        }
        if (Date.now() - start >= timeout) {
          clearInterval(interval);
          reject(new Error("Transcript text load nahi ho paya."));
        }
      }, 200);
    });
  }

  // =========================================================
  // 5. MAIN COPY HANDLER
  // =========================================================
  async function handleClick() {
    const btn = document.getElementById(BUTTON_ID);
    if (!btn) return;

    try {
      btn.textContent = "⏳ Copying...";
      btn.disabled = true;

      await openTranscript();
      const panel = await waitForTranscriptPanel();
      const text = await waitForTranscriptText(panel);

      await navigator.clipboard.writeText(text);

      btn.textContent = "✓ Copied!";
      setTimeout(() => {
        btn.textContent = "📜 Transcript";
        btn.disabled = false;
      }, 1500);
    } catch (err) {
      console.error(err);
      btn.textContent = "❌ Failed";
      alert(err.message);
      setTimeout(() => {
        btn.textContent = "📜 Transcript";
        btn.disabled = false;
      }, 2000);
    }
  }

  // =========================================================
  // 6. INJECTION ENGINE (No Reload Needed)
  // =========================================================
  function injectButton() {
    if (!window.location.pathname.startsWith("/watch")) return;

    const target =
      document.querySelector("ytd-watch-metadata #top-level-buttons-computed") ||
      document.querySelector("#top-level-buttons-computed") ||
      document.querySelector("#actions-inner #top-level-buttons-computed") ||
      document.querySelector("#owner");

    if (!target) return;

    // Agar target container me button already exist karta hai, return
    if (target.querySelector(`#${BUTTON_ID}`)) return;

    // Agar DOM me purana detached button hai toh clean karo
    const oldBtn = document.getElementById(BUTTON_ID);
    if (oldBtn) oldBtn.remove();

    const isDarkMode = document.documentElement.hasAttribute("dark");

    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.textContent = "📜 Transcript";
    button.style.cssText = `
      border: 1px solid ${isDarkMode ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.1)"};
      border-radius: 18px;
      padding: 0 14px;
      height: 36px;
      margin-right: 8px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      background: ${isDarkMode ? "#272727" : "#f2f2f2"};
      color: ${isDarkMode ? "#ffffff" : "#0f0f0f"};
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    `;

    button.addEventListener("click", handleClick);
    target.prepend(button);
  }

  // YouTube navigation watcher
  let checkTimer = setInterval(injectButton, 400);

  document.addEventListener("yt-navigate-finish", () => {
    clearInterval(checkTimer);
    setTimeout(() => {
      injectButton();
      checkTimer = setInterval(injectButton, 400);
    }, 200);
  });
})();
