<div align="center">

<img src="assets/banner.jpg" alt="YouTube One-Click Transcript" width="100%" />

# YouTube One-Click Transcript

**Copy any YouTube video's timestamped transcript in one click — and control playback speed (`1.5x` + scroll wheel) right inside the video player.**

![Version](https://img.shields.io/badge/version-2.2.0-2ba640?style=flat-square)
![Manifest](https://img.shields.io/badge/manifest-V3-065fd4?style=flat-square)
![Browsers](https://img.shields.io/badge/browsers-Chrome%20%7C%20Brave%20%7C%20Edge-1f2328?style=flat-square)
![Privacy](https://img.shields.io/badge/privacy-100%25%20local-6e7681?style=flat-square)

</div>

---

## Features

| Feature | What it does | How to use |
| :--- | :--- | :--- |
| **📜 One-Click Transcript** | Copies the full video transcript with timestamps (e.g. `1:54 ...`) straight to your clipboard. | Click **📜 Transcript** below any video. |
| **⚡ 1.5x Quick Toggle** | Switches playback speed between normal (`1x`) and `1.5x` without opening YouTube menus. | Click the **`1x` / `1.5x`** pill inside the player bar. |
| **🎚️ Speed Scroller** | Smoothly adjusts playback from **`0.25x` to `4x`** (`0.25x` steps, or `0.05x` fine slider). | **Scroll** directly on the pill, or **hover** to open the scroller. |
| **🪟 Backup Copy Popup** | Automatically shows a clean copy box if your browser blocks auto-clipboard access. | Click **Copy Transcript** inside the popup. |

---

## Visual Guide

### 1. Copy Transcripts in One Click

<p align="center">
  <img src="assets/ui-preview.svg" alt="YouTube One-Click Transcript UI Preview and States" width="100%" />
</p>

### 2. Toggle `1.5x` & Scroll Any Speed (`0.25x` – `4x`)

<p align="center">
  <img src="assets/speed-preview.svg" alt="YouTube Player 1.5x Button and Speed Scroller Preview" width="100%" />
</p>

> **Pro Tip:** Hold `Shift` while scrolling (or scroll directly on the bottom slider) for ultra-fine **`0.05x`** speed steps.

---

## Use Cases

- **Summarize with AI** — Grab a 1-hour podcast or tutorial transcript in 1 second and paste it into ChatGPT, Claude, or Gemini.
- **Study & Watch Faster** — Click once for `1.5x`, or scroll on the player pill to fly through lectures up to `4x`.
- **Take Timestamped Notes** — Every copied line keeps its timestamp (`0:42 ...`) so you can jump back to exact moments in Notion, Obsidian, or Google Docs.

---

## Install in 60 Seconds

No coding tools required. Install directly in Chrome, Brave, Edge, or Arc:

<p align="center">
  <img src="assets/install-steps.svg" alt="4-Step Beginner Installation Guide" width="100%" />
</p>

1. Click the green **Code** button at the top of this page → **Download ZIP** (or run `git clone https://github.com/hrxhit/youtube-one-click-transcript.git`).
2. **Unzip** the downloaded folder somewhere safe (so you don't accidentally delete it later).
3. Open a new tab and go to **`chrome://extensions`** (or `brave://extensions` / `edge://extensions`).
4. Turn **ON** **Developer mode** (switch in the top-right corner).
5. Click **Load unpacked** (top-left) and select the unzipped folder (the one containing `manifest.json`).
6. Open any YouTube video and **refresh the tab once** — you're ready!

---

## Quick FAQ

<details>
<summary><strong>The buttons didn't appear right after installing — why?</strong></summary>

Just refresh any already-open YouTube tab (`F5` or `Ctrl+R`). Chrome only injects newly installed extensions into tabs loaded or refreshed after installation.

</details>

<details>
<summary><strong>Is my data or watch history sent anywhere?</strong></summary>

No. Everything runs **100% locally** inside your browser on `youtube.com` using only the `clipboardWrite` permission. There are no external servers, analytics, or tracking.

</details>

<details>
<summary><strong>What if a video says "❌ Failed"?</strong></summary>

That video doesn't have captions or a transcript available on YouTube (common on newly uploaded videos or livestreams before captions process).

</details>

<details>
<summary><strong>Does the speed button work with YouTube's built-in shortcuts?</strong></summary>

Yes! Native shortcuts (`Shift + >`, `Shift + <`, `Space`, `k`, `f`) continue working normally and stay synced with the speed pill.

</details>
