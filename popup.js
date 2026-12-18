(() => {
  "use strict";

  const TOGGLE_FIELDS = [
    { key: "showTranscriptButton", id: "toggle-transcript" },
    { key: "showSpeedControl", id: "toggle-speed" },
    { key: "showQualityControl", id: "toggle-quality" },
  ];

  const DEFAULTS = Object.fromEntries(TOGGLE_FIELDS.map(({ key }) => [key, true]));
  const versionBadge = document.getElementById("ext-version");

  if (versionBadge && chrome?.runtime?.getManifest) {
    const manifest = chrome.runtime.getManifest();
    if (manifest?.version) {
      versionBadge.textContent = `v${manifest.version}`;
    }
  }

  function getToggleElement(id) {
    return document.getElementById(id);
  }

  function applyToUI(settings) {
    for (const { key, id } of TOGGLE_FIELDS) {
      const el = getToggleElement(id);
      if (el) el.checked = settings[key] !== false;
    }
  }

  function saveSetting(key, value) {
    chrome.storage.local.set({ [key]: value });
  }

  chrome.storage.local.get(DEFAULTS, (items) => {
    applyToUI({ ...DEFAULTS, ...items });
  });

  for (const { key, id } of TOGGLE_FIELDS) {
    const el = getToggleElement(id);
    if (el) {
      el.addEventListener("change", () => {
        saveSetting(key, el.checked);
      });
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    for (const { key, id } of TOGGLE_FIELDS) {
      if (changes[key]) {
        const el = getToggleElement(id);
        if (el) el.checked = changes[key].newValue !== false;
      }
    }
  });
})();
