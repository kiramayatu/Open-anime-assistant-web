/* Open Assistant Web Studio — Mobile / Remote Homelab PWA Companion Polish
 * - Registers security-hardened Service Worker (/sw.js)
 * - Scoped mobile-only (@media (max-width: 768px)) ergonomics: safe-area padding,
 *   no iOS input auto-zoom, Low-Bandwidth / Compact Avatar toggle (pauses heavy Live2D
 *   canvas on mobile battery/data), and 1-tap PWA Install button.
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") {
      return;
    }
  } catch (_) {}

  const STYLE_ID = "oa-mobile-pwa-style";
  const BAR_ID = "oa-mobile-pwa-bar";
  const LITE_STORAGE_KEY = "oaMobileLiteMode";

  let deferredInstallPrompt = null;
  let liteMode = localStorage.getItem(LITE_STORAGE_KEY) === "1";

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    const isSecure =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecure) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      #${BAR_ID} {
        display: none;
      }
      /* Low-bandwidth / Lite Mode hides Live2D canvas to save phone GPU & battery */
      html.oa-mobile-lite #live2d-internal-wrapper,
      html.oa-mobile-lite canvas {
        visibility: hidden !important;
        pointer-events: none !important;
      }
      @media (max-width: 768px) {
        body {
          padding-bottom: env(safe-area-inset-bottom, 0px);
          overscroll-behavior-y: contain;
        }
        /* Prevent iOS Safari auto-zooming when tapping chat text inputs */
        input[type="text"], textarea {
          font-size: 16px !important;
        }
        /* Make Studio Settings modal fit phone screens cleanly */
        [data-studio-modal], [role="dialog"] {
          max-width: 98vw !important;
          max-height: 92dvh !important;
        }
        #${BAR_ID} {
          position: fixed;
          top: calc(env(safe-area-inset-top, 0px) + 52px);
          right: 10px;
          z-index: 9990;
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-family: Inter, system-ui, -apple-system, sans-serif;
        }
        #${BAR_ID} .oa-mpwa-pill {
          border: 1px solid rgba(148, 163, 184, 0.28);
          background: rgba(15, 20, 34, 0.88);
          backdrop-filter: blur(10px);
          color: #e2e8f0;
          border-radius: 999px;
          padding: 5px 10px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
          white-space: nowrap;
        }
        #${BAR_ID} .oa-mpwa-pill.active {
          border-color: rgba(59, 130, 246, 0.7);
          background: rgba(37, 99, 235, 0.36);
          color: #ffffff;
        }
      }
    `;
    document.head.appendChild(st);
  }

  function applyLiteMode(on) {
    liteMode = Boolean(on);
    try {
      localStorage.setItem(LITE_STORAGE_KEY, liteMode ? "1" : "0");
    } catch (_) {}
    document.documentElement.classList.toggle("oa-mobile-lite", liteMode);
    const btn = document.getElementById("oa-mpwa-lite-btn");
    if (btn) {
      btn.classList.toggle("active", liteMode);
      btn.textContent = liteMode ? "⚡ Lite: ON" : "⚡ Lite: OFF";
    }
  }

  function ensureMobileBar() {
    ensureStyles();
    if (document.getElementById(BAR_ID)) return;

    const bar = document.createElement("div");
    bar.id = BAR_ID;

    const liteBtn = document.createElement("button");
    liteBtn.id = "oa-mpwa-lite-btn";
    liteBtn.type = "button";
    liteBtn.className = "oa-mpwa-pill";
    liteBtn.title = "Pause Live2D rendering to save mobile battery & bandwidth";
    liteBtn.addEventListener("click", () => applyLiteMode(!liteMode));

    const installBtn = document.createElement("button");
    installBtn.id = "oa-mpwa-install-btn";
    installBtn.type = "button";
    installBtn.className = "oa-mpwa-pill active";
    installBtn.style.display = deferredInstallPrompt ? "inline-block" : "none";
    installBtn.textContent = "📲 Install App";
    installBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } catch (_) {}
      deferredInstallPrompt = null;
      installBtn.style.display = "none";
    });

    bar.append(liteBtn, installBtn);
    document.body.appendChild(bar);
    applyLiteMode(liteMode);
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById("oa-mpwa-install-btn");
    if (btn) btn.style.display = "inline-block";
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    const btn = document.getElementById("oa-mpwa-install-btn");
    if (btn) btn.style.display = "none";
  });

  registerServiceWorker();
  if (document.body) {
    ensureMobileBar();
  } else {
    document.addEventListener("DOMContentLoaded", ensureMobileBar);
  }
})();

