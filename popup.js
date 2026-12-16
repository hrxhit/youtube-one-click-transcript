(() => {
  "use strict";

  const DEFAULTS = {
    showTranscriptButton: true,
    showSpeedControl: true,
  };

  const transcriptToggle = document.getElementById("toggle-transcript");
  const speedToggle = document.getElementById("toggle-speed");
  const versionBadge = document.getElementById("ext-version");

  if (versionBadge && chrome?.runtime?.getManifest) {
    const manifest = chrome.runtime.getManifest();
    if (manifest?.version) {
      versionBadge.textContent = `v${manifest.version}`;
    }
  }

  function applyToUI(settings) {
    transcriptToggle.checked = settings.showTranscriptButton !== false;
    speedToggle.checked = settings.showSpeedControl !== false;
  }

  function saveSetting(key, value) {
    chrome.storage.local.set({ [key]: value });
  }

  chrome.storage.local.get(DEFAULTS, (items) => {
    applyToUI({ ...DEFAULTS, ...items });
  });

  transcriptToggle.addEventListener("change", () => {
    saveSetting("showTranscriptButton", transcriptToggle.checked);
  });

  speedToggle.addEventListener("change", () => {
    saveSetting("showSpeedControl", speedToggle.checked);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.showTranscriptButton) {
      transcriptToggle.checked = changes.showTranscriptButton.newValue !== false;
    }
    if (changes.showSpeedControl) {
      speedToggle.checked = changes.showSpeedControl.newValue !== false;
    }
  });
})();
