// inject.js — Runs in YouTube's MAIN world (page JS + same-origin InnerTube access)
(() => {
  "use strict";

  if (window.__ytTranscriptInjected) return;
  window.__ytTranscriptInjected = true;

  // Cache captured PoTokens / timedtext responses keyed by videoId
  const timedtextCache = new Map();
  const timedtextWaiters = new Map();

  function notifyTimedtextWaiters(vid) {
    const waiters = timedtextWaiters.get(vid);
    if (!waiters || waiters.length === 0) return;
    const entry = timedtextCache.get(vid);
    if (!entry?.body) return;
    timedtextWaiters.delete(vid);
    for (const resolve of waiters) resolve(entry);
  }

  function rememberTimedtextUrl(urlStr, bodyText) {
    try {
      const u = new URL(urlStr, window.location.origin);
      if (!u.pathname.includes("/api/timedtext")) return;
      const vid = u.searchParams.get("v");
      if (!vid) return;
      const prev = timedtextCache.get(vid) || {};
      const pot = u.searchParams.get("pot");
      const potc = u.searchParams.get("potc");
      timedtextCache.set(vid, {
        url: u.toString(),
        pot: pot || prev.pot || null,
        potc: potc || prev.potc || null,
        body: bodyText && bodyText.length > 20 ? bodyText : prev.body || null,
      });
      if (bodyText && bodyText.length > 20) {
        notifyTimedtextWaiters(vid);
      }
    } catch {}
  }

  // Passively intercept fetch & XHR from document_start to capture live pot tokens
  const origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function (...args) {
      const urlStr = typeof args[0] === "string" ? args[0] : args[0]?.url;
      if (urlStr && urlStr.includes("/api/timedtext")) {
        rememberTimedtextUrl(urlStr, null);
        return origFetch.apply(this, args).then((res) => {
          try {
            res.clone().text().then((txt) => rememberTimedtextUrl(urlStr, txt)).catch(() => {});
          } catch {}
          return res;
        });
      }
      return origFetch.apply(this, args);
    };
  }

  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ytTranscriptUrl = typeof url === "string" ? url : String(url || "");
    if (this.__ytTranscriptUrl.includes("/api/timedtext")) {
      rememberTimedtextUrl(this.__ytTranscriptUrl, null);
    }
    return origXhrOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    if (this.__ytTranscriptUrl && this.__ytTranscriptUrl.includes("/api/timedtext")) {
      this.addEventListener("load", () => {
        try {
          if (typeof this.responseText === "string" && this.responseText.length > 20) {
            rememberTimedtextUrl(this.__ytTranscriptUrl, this.responseText);
          }
        } catch {}
      });
    }
    return origXhrSend.apply(this, args);
  };

  function getCurrentVideoId() {
    const u = new URL(window.location.href);
    if (u.searchParams.get("v")) return u.searchParams.get("v");
    const m = u.pathname.match(/^\/(?:live|shorts|embed)\/([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : null;
  }

  function getCookie(name) {
    const match = document.cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
    return match ? decodeURIComponent(match[1]) : null;
  }

  async function sha1Hex(text) {
    const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  async function buildAuthHeaders() {
    const headers = {
      "Content-Type": "application/json",
      "X-Youtube-Client-Name": String(window.ytcfg?.get?.("INNERTUBE_CONTEXT_CLIENT_NAME") || 1),
      "X-Youtube-Client-Version": window.ytcfg?.get?.("INNERTUBE_CLIENT_VERSION") || "2.20261209.09.00",
    };

    if (window.crypto?.subtle) {
      const ts = Math.floor(Date.now() / 1000);
      const origin = window.location.origin;
      const cookieMap = [
        ["SAPISIDHASH", getCookie("SAPISID") || getCookie("__Secure-3PAPISID")],
        ["SAPISID1PHASH", getCookie("__Secure-1PAPISID")],
        ["SAPISID3PHASH", getCookie("__Secure-3PAPISID")],
      ];
      const parts = [];
      for (const [scheme, val] of cookieMap) {
        if (!val) continue;
        try {
          const hex = await sha1Hex(`${ts} ${val} ${origin}`);
          parts.push(`${scheme} ${ts}_${hex}`);
        } catch {}
      }
      if (parts.length > 0) {
        headers["Authorization"] = parts.join(" ");
        headers["X-Origin"] = origin;
      }
    }

    return headers;
  }

  async function waitForInnertubeContext(timeoutMs = 1500) {
    const readCtx = () =>
      window.ytcfg?.get?.("INNERTUBE_CONTEXT") || window.ytcfg?.data_?.INNERTUBE_CONTEXT || null;

    let ctx = readCtx();
    if (ctx && typeof ctx === "object") return ctx;

    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      await new Promise((r) => setTimeout(r, 100));
      ctx = readCtx();
      if (ctx && typeof ctx === "object") return ctx;
    }

    return {
      client: {
        clientName: "WEB",
        clientVersion: window.ytcfg?.get?.("INNERTUBE_CLIENT_VERSION") || "2.20261209.09.00",
        hl: document.documentElement.lang || "en",
      },
    };
  }

  function encodeVarint(n) {
    const out = [];
    let val = n >>> 0;
    while (val >= 0x80) {
      out.push((val & 0x7f) | 0x80);
      val >>>= 7;
    }
    out.push(val);
    return out;
  }

  function encodeTranscriptPanelParams(videoId) {
    const vb = new TextEncoder().encode(videoId);
    const inner = [0x0a, ...encodeVarint(vb.length), ...vb, 0x18, 0x01];
    // Outer field 149 (tag 0xaa, 0x09, wire type 2)
    const outer = [0xaa, 0x09, ...encodeVarint(inner.length), ...inner];
    let bin = "";
    for (const b of outer) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  function extractSegmentsFromJson(root) {
    const lines = [];

    function walk(node) {
      if (!node || typeof node !== "object") return;

      if (node.transcriptSegmentViewModel) {
        const vm = node.transcriptSegmentViewModel;
        const txt =
          vm.simpleText ||
          vm.snippet?.elementsAttributedString?.content ||
          (Array.isArray(vm.snippet?.runs) ? vm.snippet.runs.map((r) => r.text || "").join("") : "");
        if (txt) {
          const clean = txt.replace(/\s+/g, " ").trim();
          if (clean) lines.push(clean);
        }
        return;
      }

      if (node.transcriptSegmentRenderer) {
        const sr = node.transcriptSegmentRenderer;
        const txt =
          (Array.isArray(sr.snippet?.runs) ? sr.snippet.runs.map((r) => r.text || "").join("") : "") ||
          sr.snippet?.simpleText ||
          "";
        if (txt) {
          const clean = txt.replace(/\s+/g, " ").trim();
          if (clean) lines.push(clean);
        }
        return;
      }

      if (Array.isArray(node)) {
        for (const item of node) walk(item);
      } else {
        for (const key of Object.keys(node)) walk(node[key]);
      }
    }

    walk(root);
    return lines.join(" ").replace(/\s+/g, " ").trim();
  }

  function findPanelParamsInWatchData(videoId) {
    const result = { panelParams: null, legacyParams: null };
    const roots = [];

    const sec = document.querySelector("ytd-video-description-transcript-section-renderer");
    if (sec?.data && getCurrentVideoId() === videoId) roots.push(sec.data);

    const flexy = document.querySelector("ytd-watch-flexy");
    if (flexy?.data && (flexy.videoId === videoId || flexy.getAttribute?.("video-id") === videoId)) {
      roots.push(flexy.data);
    }

    if (window.ytInitialData && getCurrentVideoId() === videoId) {
      roots.push(window.ytInitialData);
    }

    const seen = new WeakSet();
    function walk(node, depth) {
      if (!node || typeof node !== "object" || depth > 25 || seen.has(node)) return;
      seen.add(node);

      if (
        node.updateEngagementPanelContentCommand?.contentSourcePanelIdentifier?.tag ===
          "PAmodern_transcript_view" &&
        node.updateEngagementPanelContentCommand?.globalConfiguration?.params
      ) {
        result.panelParams = node.updateEngagementPanelContentCommand.globalConfiguration.params;
        return;
      }

      if (node.getTranscriptEndpoint?.params && !result.legacyParams) {
        result.legacyParams = node.getTranscriptEndpoint.params;
      }

      if (Array.isArray(node)) {
        for (const item of node) {
          walk(item, depth + 1);
          if (result.panelParams) return;
        }
      } else {
        for (const key of Object.keys(node)) {
          walk(node[key], depth + 1);
          if (result.panelParams) return;
        }
      }
    }

    for (const root of roots) {
      walk(root, 0);
      if (result.panelParams) break;
    }

    return result;
  }

  async function fetchViaGetPanel(videoId, discoveredParams) {
    const params = discoveredParams || encodeTranscriptPanelParams(videoId);
    const [context, headers] = await Promise.all([waitForInnertubeContext(), buildAuthHeaders()]);
    const res = await origFetch.call(window, "/youtubei/v1/get_panel?prettyPrint=false", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({
        context,
        panelId: "PAmodern_transcript_view",
        params,
      }),
    });
    if (!res.ok) {
      console.warn("[YT Transcript] get_panel HTTP", res.status);
      return "";
    }
    const json = await res.json();
    return extractSegmentsFromJson(json);
  }

  async function fetchViaLegacyGetTranscript(legacyParams) {
    if (!legacyParams) return "";
    const apiKey = window.ytcfg?.get?.("INNERTUBE_API_KEY");
    if (!apiKey) return "";
    const [context, headers] = await Promise.all([waitForInnertubeContext(), buildAuthHeaders()]);
    const res = await origFetch.call(window, `/youtubei/v1/get_transcript?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ context, params: legacyParams }),
    });
    if (!res.ok) {
      console.warn("[YT Transcript] get_transcript HTTP", res.status);
      return "";
    }
    const json = await res.json();
    return extractSegmentsFromJson(json);
  }

  function getCaptionTracksForVideo(videoId) {
    try {
      const player = document.getElementById("movie_player");
      if (player && typeof player.getPlayerResponse === "function") {
        const resp = player.getPlayerResponse();
        if (resp?.videoDetails?.videoId === videoId) {
          const tracks = resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
          if (Array.isArray(tracks) && tracks.length > 0) return tracks;
        }
      }
    } catch {}

    try {
      const init = window.ytInitialPlayerResponse;
      if (init?.videoDetails?.videoId === videoId) {
        const tracks = init?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        if (Array.isArray(tracks) && tracks.length > 0) return tracks;
      }
    } catch {}

    return null;
  }

  function decodeEntities(str) {
    if (!str || !str.includes("&")) return str;
    const doc = new DOMParser().parseFromString(str, "text/html");
    return doc.documentElement.textContent || str;
  }

  function parseTimedtextPayload(raw) {
    if (!raw || raw.length < 10) return "";
    const trimmed = raw.trim();

    if (trimmed.startsWith("{")) {
      try {
        const json = JSON.parse(trimmed);
        if (Array.isArray(json.events)) {
          const parts = [];
          for (const ev of json.events) {
            if (!Array.isArray(ev.segs)) continue;
            const seg = ev.segs.map((s) => s.utf8 || "").join("").replace(/\n/g, " ").trim();
            if (seg) parts.push(seg);
          }
          const full = parts.join(" ").replace(/\s+/g, " ").trim();
          if (full) return full;
        }
      } catch {}
    }

    if (trimmed.includes("<")) {
      try {
        const doc = new DOMParser().parseFromString(trimmed, "text/xml");
        const nodes = doc.querySelectorAll("text, p, s");
        if (nodes.length > 0) {
          const parts = [];
          for (const node of nodes) {
            const txt = decodeEntities(node.textContent || "").replace(/\s+/g, " ").trim();
            if (txt) parts.push(txt);
          }
          const full = parts.join(" ").replace(/\s+/g, " ").trim();
          if (full) return full;
        }
      } catch {}
    }

    return "";
  }

  async function fetchViaTimedtext(videoId) {
    const cached = timedtextCache.get(videoId);
    if (cached?.body) {
      const parsed = parseTimedtextPayload(cached.body);
      if (parsed) return parsed;
    }

    const tracks = getCaptionTracksForVideo(videoId);
    if (!tracks || tracks.length === 0) return "";

    const track =
      tracks.find((t) => t.languageCode === "en") ||
      tracks.find((t) => (t.languageCode || "").startsWith("en")) ||
      tracks[0];

    if (!track?.baseUrl) return "";

    const u = new URL(track.baseUrl);
    u.searchParams.set("fmt", "json3");
    if (cached?.pot) {
      u.searchParams.set("potc", cached.potc || "1");
      u.searchParams.set("pot", cached.pot);
    }

    const res = await origFetch.call(window, u.toString(), { credentials: "include" });
    if (!res.ok) return "";
    const raw = await res.text();
    const parsed = parseTimedtextPayload(raw);
    if (parsed) return parsed;

    // Last-resort PoToken capture via player captions button if video is not in ad state
    const player = document.getElementById("movie_player");
    const ccBtn = document.querySelector(".ytp-subtitles-button");
    if (player && ccBtn && !ccBtn.disabled && !player.classList.contains("ad-showing")) {
      const wasOn = ccBtn.getAttribute("aria-pressed") === "true";
      if (!wasOn) {
        const waitPromise = new Promise((resolve) => {
          const list = timedtextWaiters.get(videoId) || [];
          list.push(resolve);
          timedtextWaiters.set(videoId, list);
          setTimeout(() => resolve(null), 2000);
        });
        ccBtn.click();
        const entry = await waitPromise;
        // Restore CC state
        if (ccBtn.getAttribute("aria-pressed") === "true") ccBtn.click();
        if (entry?.body) {
          const p = parseTimedtextPayload(entry.body);
          if (p) return p;
        }
      }
    }

    return "";
  }

  function extractFromOpenDom() {
    const nodes = document.querySelectorAll(
      "transcript-segment-view-model .ytAttributedStringHost, ytd-transcript-segment-renderer .segment-text"
    );
    if (!nodes.length) return "";
    const parts = [];
    for (const n of nodes) {
      const t = (n.textContent || "").replace(/\s+/g, " ").trim();
      if (t) parts.push(t);
    }
    return parts.join(" ").trim();
  }

  async function resolveTranscript(videoId) {
    const vid = videoId || getCurrentVideoId();
    if (!vid) throw new Error("Video ID nahi mila.");

    const { panelParams, legacyParams } = findPanelParamsInWatchData(vid);

    try {
      const panelText = await fetchViaGetPanel(vid, panelParams);
      if (panelText) return { text: panelText, source: "get_panel" };
    } catch (e) {
      console.warn("[YT Transcript] get_panel error:", e);
    }

    if (legacyParams) {
      try {
        const legacyText = await fetchViaLegacyGetTranscript(legacyParams);
        if (legacyText) return { text: legacyText, source: "get_transcript" };
      } catch (e) {
        console.warn("[YT Transcript] get_transcript error:", e);
      }
    }

    try {
      const ttText = await fetchViaTimedtext(vid);
      if (ttText) return { text: ttText, source: "timedtext" };
    } catch (e) {
      console.warn("[YT Transcript] timedtext error:", e);
    }

    const domText = extractFromOpenDom();
    if (domText) return { text: domText, source: "dom" };

    throw new Error("Is video me transcript available nahi hai.");
  }

  window.addEventListener("YT_TRANSCRIPT_GET", async (ev) => {
    const { requestId, videoId } = ev.detail || {};
    try {
      const result = await resolveTranscript(videoId);
      window.dispatchEvent(
        new CustomEvent("YT_TRANSCRIPT_RESULT", {
          detail: JSON.stringify({ requestId, ok: true, ...result }),
        })
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent("YT_TRANSCRIPT_RESULT", {
          detail: JSON.stringify({
            requestId,
            ok: false,
            error: err?.message || "Transcript fetch failed.",
          }),
        })
      );
    }
  });
})();
