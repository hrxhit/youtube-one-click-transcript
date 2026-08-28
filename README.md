# YouTube One-Click Transcript

A browser extension that adds a **Transcript** button to YouTube video pages.

Clicking the button opens YouTube's transcript, extracts the transcript text, and copies it directly to the clipboard.

## Installation

1. Download this repository using **Code → Download ZIP**.
2. Extract the ZIP.
3. Open `chrome://extensions` in Chrome.
4. Enable **Developer mode**.
5. Click **Load unpacked**.
6. Select the extracted folder containing `manifest.json`.
7. Open a YouTube video.

The **Transcript** button will appear on the video page.

## Requirements

- Chrome or another Chromium-based browser
- The YouTube video must have a transcript available

## How It Works

The extension uses YouTube's native transcript interface. It does not use an external API or backend.

## Limitations

- YouTube UI changes may affect the extension.
- Videos without an available transcript cannot be copied.

## License

MIT
