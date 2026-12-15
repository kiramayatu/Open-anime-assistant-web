/* Open Assistant Web Studio — Live Mode <-> Desktop Mode Bridge
 * - Renames legacy "Pet Mode" -> "Desktop Mode" and enables it in the browser
 * - Dark-themes the Mode dropdown menu to match Assistant Studio
 * - Launches or focuses the Rust Desktop Companion via /api/desktop/companion/launch
 * - Automatically mutes Web Studio audio while Desktop Mode is active (prevents double TTS)
 * - Broadcasts Live Mode resume via /api/desktop/companion/mode when returning to Web Studio
 */
(function () {
  "use strict";

  // Do not run inside the transparent desktop Live2D overlay iframe
  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") {
      return;
    }
  } catch (_) {}

  const STYLE_ID = "oa-desktop-mode-bridge-style";
  const BANNER_ID = "oa-desktop-mode-banner";

  let currentMode = "live"; // "live" | "desktop"
  let savedVolume = null;

  function getApiKey() {
    try {
      const raw =
        localStorage.getItem("assistantApiKey") ||
        localStorage.getItem("vtuberApiKey") ||
        "";
      return String(raw).trim().replace(/^['"]+|['"]+$/g, "");
    } catch (_) {
      return "";
    }
  }

  function getBaseUrl() {
    if (typeof window.__olvResolveBaseUrl === "function") {
      return window.__olvResolveBaseUrl();
    }
    return window.location.origin;
  }

  async function apiGet(path) {
    const key = getApiKey();
    const headers = {};
    if (key) headers.Authorization = "Bearer " + key;
    const resp = await fetch(getBaseUrl() + path, { method: "GET", headers });
    if (!resp.ok) return null;
    try {
      return await resp.json();
    } catch (_) {
      return null;
    }
  }

  function isSafeHttpsUrl(raw) {
    try {
      const u = new URL(String(raw || ""));
      return u.protocol === "https:";
    } catch (_) {
      return false;
    }
  }

  async function apiPost(path, body) {
    const key = getApiKey();
    const headers = { "Content-Type": "application/json" };
    if (key) headers.Authorization = "Bearer " + key;
    const resp = await fetch(getBaseUrl() + path, {
      method: "POST",
      headers,
      body: JSON.stringify(body || {}),
    });
    let data = null;
    try {
      data = await resp.json();
    } catch (_) {}
    if (!resp.ok) {
      throw new Error((data && (data.detail || data.message)) || "HTTP " + resp.status);
    }
    return data;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      /* Dark-theme the Live Mode / Desktop Mode dropdown menu */
      .oa-mode-menu-dark {
        background: rgba(15, 20, 34, 0.96) !important;
        color: #f1f5f9 !important;
        border: 1px solid rgba(148, 163, 184, 0.22) !important;
        border-radius: 12px !important;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45) !important;
        backdrop-filter: blur(12px) !important;
        padding: 5px !important;
      }
      .oa-mode-menu-dark [role="menuitemradio"],
      .oa-mode-menu-dark [role="menuitem"] {
        color: #e2e8f0 !important;
        border-radius: 8px !important;
        cursor: pointer !important;
        opacity: 1 !important;
        pointer-events: auto !important;
        transition: background 0.14s ease !important;
      }
      .oa-mode-menu-dark [role="menuitemradio"]:hover,
      .oa-mode-menu-dark [role="menuitem"]:hover {
        background: rgba(59, 130, 246, 0.22) !important;
        color: #ffffff !important;
      }
      .oa-mode-menu-dark [data-oa-mode-active="true"] {
        background: rgba(37, 99, 235, 0.26) !important;
        color: #ffffff !important;
        font-weight: 600 !important;
      }
      /* Hide Chakra's hardcoded checkmark on the inactive mode and render our synced checkmark */
      .oa-mode-menu-dark [data-oa-mode-active="false"] svg,
      .oa-mode-menu-dark [data-oa-mode-active="false"] [data-part="item-indicator"] {
        visibility: hidden !important;
        opacity: 0 !important;
      }
      .oa-mode-menu-dark .oa-mode-check {
        position: absolute;
        left: 9px;
        top: 50%;
        transform: translateY(-50%);
        font-size: 13px;
        line-height: 1;
        color: #93c5fd;
        pointer-events: none;
      }
      .oa-mode-menu-dark [data-oa-mode-active="false"] .oa-mode-check {
        display: none !important;
      }
      .oa-mode-menu-dark [data-oa-mode-active="true"] [data-part="item-indicator"] {
        visibility: hidden !important;
      }
      #${BANNER_ID} {
        position: fixed;
        top: 14px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 99999;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 14px;
        border-radius: 999px;
        background: rgba(15, 20, 34, 0.94);
        border: 1px solid rgba(59, 130, 246, 0.55);
        color: #f1f5f9;
        font-family: Inter, system-ui, -apple-system, sans-serif;
        font-size: 12.5px;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
        backdrop-filter: blur(12px);
      }
      #${BANNER_ID} .oa-dm-btn {
        border: 1px solid rgba(96, 165, 250, 0.55);
        background: rgba(37, 99, 235, 0.34);
        color: #ffffff;
        border-radius: 999px;
        padding: 4px 11px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        text-decoration: none;
      }
      #${BANNER_ID} .oa-dm-btn:hover {
        background: rgba(37, 99, 235, 0.52);
      }
      #${BANNER_ID} .oa-dm-close {
        border: none;
        background: transparent;
        color: rgba(226, 232, 240, 0.65);
        cursor: pointer;
        font-size: 15px;
        line-height: 1;
        padding: 2px 4px;
      }
      #${BANNER_ID} .oa-dm-close:hover {
        color: #ffffff;
      }
    `;
    document.head.appendChild(style);
  }

  function muteWebStudioAudio(mute) {
    if (mute) {
      if (savedVolume === null) {
        savedVolume = typeof window.assistantVolume === "number" ? window.assistantVolume : 1.0;
      }
      window.assistantVolume = 0;
      document.querySelectorAll("audio").forEach((a) => {
        try {
          a.muted = true;
          a.pause();
        } catch (_) {}
      });
    } else {
      if (savedVolume !== null) {
        window.assistantVolume = savedVolume;
        savedVolume = null;
      }
      document.querySelectorAll("audio").forEach((a) => {
        try {
          a.muted = false;
        } catch (_) {}
      });
    }
  }

  function removeBanner() {
    const existing = document.getElementById(BANNER_ID);
    if (existing) existing.remove();
  }

  function showBanner(message, actionLabel, onAction, linkHref) {
    ensureStyles();
    removeBanner();
    const bar = document.createElement("div");
    bar.id = BANNER_ID;

    const msgSpan = document.createElement("span");
    msgSpan.textContent = message;
    bar.appendChild(msgSpan);

    if (linkHref && isSafeHttpsUrl(linkHref)) {
      const a = document.createElement("a");
      a.className = "oa-dm-btn";
      a.href = linkHref;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = actionLabel || "Download";
      bar.appendChild(a);
    } else if (actionLabel && typeof onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "oa-dm-btn";
      btn.textContent = actionLabel;
      btn.addEventListener("click", onAction);
      bar.appendChild(btn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "oa-dm-close";
    closeBtn.title = "Dismiss";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", removeBanner);
    bar.appendChild(closeBtn);

    document.body.appendChild(bar);
  }

  async function switchToDesktopMode() {
    currentMode = "desktop";
    muteWebStudioAudio(true);
    enhanceModeMenus();
    try {
      const res = await apiPost("/api/desktop/companion/launch", {});
      if (res && (res.already_running || res.launched)) {
        const msg = res.launched
          ? "🖥️ Launching Desktop Companion — Web Studio audio muted"
          : "🖥️ Switched to Desktop Mode — Web Studio audio muted";
        showBanner(msg, "Return to Live Mode", () => switchToLiveMode());
      } else {
        const fallbackUrl =
          "https://github.com/kiramayatu/Open-anime-assistant/releases/latest";
        const safeUrl =
          res && isSafeHttpsUrl(res.download_url) ? res.download_url : fallbackUrl;
        showBanner(
          "🖥️ Desktop Companion app not found on this machine.",
          "Download Desktop App",
          null,
          safeUrl
        );
      }
    } catch (err) {
      currentMode = "live";
      muteWebStudioAudio(false);
      enhanceModeMenus();
      showBanner("Could not switch to Desktop Mode: " + (err && err.message ? err.message : err));
    }
  }

  async function switchToLiveMode() {
    currentMode = "live";
    muteWebStudioAudio(false);
    removeBanner();
    enhanceModeMenus();
    try {
      await apiPost("/api/desktop/companion/mode", { mode: "live" });
    } catch (_) {}
  }

  async function syncInitialMode() {
    const status = await apiGet("/api/desktop/companion/status").catch(() => null);
    if (status && status.mode === "desktop" && status.running) {
      currentMode = "desktop";
      muteWebStudioAudio(true);
      showBanner(
        "🖥️ Desktop Mode active — Web Studio audio muted",
        "Return to Live Mode",
        () => switchToLiveMode()
      );
      enhanceModeMenus();
    }
  }

  function replaceLeafText(node, fromText, toText) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
    let n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue && n.nodeValue.trim() === fromText) {
        n.nodeValue = n.nodeValue.replace(fromText, toText);
      }
    }
  }

  function enhanceModeMenus() {
    const items = document.querySelectorAll('[role="menuitemradio"], [role="menuitem"]');
    for (const item of items) {
      const txt = (item.textContent || "").trim();
      const val = item.getAttribute("data-value") || "";
      const isPetItem = val === "pet" || txt === "Pet Mode" || txt === "Desktop Mode";
      const isLiveItem = val === "window" || txt === "Live Mode";
      if (!isPetItem && !isLiveItem) continue;

      ensureStyles();
      const menu = item.closest('[role="menu"]');
      if (menu) menu.classList.add("oa-mode-menu-dark");

      if (isPetItem) {
        replaceLeafText(item, "Pet Mode", "Desktop Mode");
        item.removeAttribute("disabled");
        item.removeAttribute("data-disabled");
        item.setAttribute("aria-disabled", "false");
        item.setAttribute("title", "Switch to Rust Desktop Companion (Desktop Mode)");
        item.style.position = "relative";
        if (!item.querySelector(".oa-mode-check")) {
          const chk = document.createElement("span");
          chk.className = "oa-mode-check";
          chk.textContent = "✓";
          item.prepend(chk);
        }
        item.setAttribute("data-oa-mode-active", currentMode === "desktop" ? "true" : "false");

        if (!item.dataset.oaDesktopWired) {
          item.dataset.oaDesktopWired = "1";
          item.addEventListener(
            "click",
            (e) => {
              e.preventDefault();
              e.stopPropagation();
              // Close the dropdown menu cleanly
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
              switchToDesktopMode();
            },
            true
          );
        }
      } else if (isLiveItem) {
        item.setAttribute("title", "Use Web Studio in this browser tab (Live Mode)");
        item.style.position = "relative";
        if (!item.querySelector(".oa-mode-check")) {
          const chk = document.createElement("span");
          chk.className = "oa-mode-check";
          chk.textContent = "✓";
          item.prepend(chk);
        }
        item.setAttribute("data-oa-mode-active", currentMode === "live" ? "true" : "false");
        if (!item.dataset.oaLiveWired) {
          item.dataset.oaLiveWired = "1";
          item.addEventListener(
            "click",
            () => {
              if (currentMode !== "live") {
                switchToLiveMode();
              }
            },
            true
          );
        }
      }
    }
  }

  const observer = new MutationObserver(() => enhanceModeMenus());
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    enhanceModeMenus();
    syncInitialMode();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      observer.observe(document.body, { childList: true, subtree: true });
      enhanceModeMenus();
      syncInitialMode();
    });
  }
})();

