/* Open Assistant Web Studio — Resource & Feature Manager Tab
 * Injects a native-styled "Resource Manager" tab into the Web Studio Settings
 * navigation rail ([data-studio-nav="rail"]) and renders live RAM/VRAM stats,
 * feature ON/OFF toggles, and safe optional package Install/Uninstall controls.
 */
(function () {
  "use strict";

  const NAV_BTN_ID = "oa-resource-manager-nav-btn";
  const PANE_ID = "oa-resource-manager-pane";
  const STYLE_ID = "oa-resource-manager-style";

  let active = false;
  let activeSubTab = "diagnostics"; // "diagnostics" | "modules"
  let lastSnapshot = null;
  let busyModuleId = null;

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

  async function apiFetch(path, options) {
    const key = getApiKey();
    const headers = Object.assign(
      { "Content-Type": "application/json" },
      (options && options.headers) || {}
    );
    if (key) {
      headers.Authorization = "Bearer " + key;
    }
    const resp = await fetch(
      getBaseUrl() + path,
      Object.assign({}, options, { headers })
    );
    let data = null;
    try {
      data = await resp.json();
    } catch (_) {}
    if (!resp.ok) {
      const msg = (data && (data.detail || data.message)) || "HTTP " + resp.status;
      throw new Error(msg);
    }
    return data;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${PANE_ID} {
        display: flex;
        flex-direction: column;
        gap: 16px;
        color: #f4f1fb;
        font-family: Inter, system-ui, -apple-system, sans-serif;
      }
      #${PANE_ID} .rm-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      #${PANE_ID} .rm-title {
        font-size: 19px;
        font-weight: 800;
        line-height: 1.15;
        margin: 0 0 4px 0;
      }
      #${PANE_ID} .rm-sub {
        font-size: 12.5px;
        color: rgba(244, 241, 251, 0.68);
        margin: 0;
      }
      #${PANE_ID} .rm-tabs {
        display: flex;
        gap: 8px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.2);
        padding-bottom: 10px;
      }
      #${PANE_ID} .rm-tab-btn {
        padding: 7px 14px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.25);
        background: rgba(255, 255, 255, 0.04);
        color: #cbd5e1;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      #${PANE_ID} .rm-tab-btn.active {
        background: rgba(37, 99, 235, 0.28);
        border-color: rgba(96, 165, 250, 0.65);
        color: #ffffff;
      }
      #${PANE_ID} .rm-stats {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 10px;
      }
      #${PANE_ID} .rm-stat-card {
        background: rgba(255, 255, 255, 0.045);
        border: 1px solid rgba(255, 255, 255, 0.09);
        border-radius: 12px;
        padding: 10px 13px;
      }
      #${PANE_ID} .rm-stat-label {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: rgba(244, 241, 251, 0.56);
        margin-bottom: 4px;
      }
      #${PANE_ID} .rm-stat-val {
        font-size: 15px;
        font-weight: 700;
        color: #93c5fd;
      }
      #${PANE_ID} .rm-grid {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      #${PANE_ID} .rm-card {
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.09);
        border-radius: 14px;
        padding: 14px 16px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        transition: border-color 0.15s ease;
      }
      #${PANE_ID} .rm-card.rm-enabled {
        border-color: rgba(59, 130, 246, 0.42);
      }
      #${PANE_ID} .rm-card-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      #${PANE_ID} .rm-card-meta {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      #${PANE_ID} .rm-card-name-row {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      #${PANE_ID} .rm-card-name {
        font-size: 14.5px;
        font-weight: 700;
      }
      #${PANE_ID} .rm-badge {
        font-size: 10.5px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.09);
        color: rgba(244, 241, 251, 0.78);
      }
      #${PANE_ID} .rm-badge.on {
        background: rgba(34, 197, 94, 0.16);
        color: #4ade80;
      }
      #${PANE_ID} .rm-badge.cat {
        background: rgba(139, 92, 246, 0.18);
        color: #c4b5fd;
      }
      #${PANE_ID} .rm-desc {
        font-size: 12.5px;
        color: rgba(244, 241, 251, 0.7);
        line-height: 1.4;
      }
      #${PANE_ID} .rm-switch {
        position: relative;
        display: inline-block;
        width: 44px;
        height: 24px;
        flex-shrink: 0;
      }
      #${PANE_ID} .rm-switch input {
        opacity: 0;
        width: 0;
        height: 0;
        position: absolute;
      }
      #${PANE_ID} .rm-slider {
        position: absolute;
        inset: 0;
        cursor: pointer;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.16);
        border: 1px solid rgba(255, 255, 255, 0.18);
        transition: background 0.2s ease;
      }
      #${PANE_ID} .rm-slider::before {
        content: "";
        position: absolute;
        width: 18px;
        height: 18px;
        left: 2px;
        top: 2px;
        border-radius: 50%;
        background: #fff;
        transition: transform 0.2s ease;
      }
      #${PANE_ID} .rm-switch input:checked + .rm-slider {
        background: linear-gradient(135deg, #3b82f6, #2563eb);
        border-color: rgba(96, 165, 250, 0.75);
      }
      #${PANE_ID} .rm-switch input:checked + .rm-slider::before {
        transform: translateX(20px);
      }
      #${PANE_ID} .rm-pkgs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      #${PANE_ID} .rm-pkg-pill {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: rgba(244, 241, 251, 0.78);
      }
      #${PANE_ID} .rm-pkg-pill.missing {
        opacity: 0.55;
        border-style: dashed;
      }
      #${PANE_ID} .rm-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      #${PANE_ID} .rm-btn {
        background: rgba(255, 255, 255, 0.08);
        color: #f4f1fb;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 9px;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      #${PANE_ID} .rm-btn:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.14);
      }
      #${PANE_ID} .rm-btn.primary {
        background: rgba(37, 99, 235, 0.28);
        border-color: rgba(59, 130, 246, 0.6);
      }
      #${PANE_ID} .rm-btn.danger {
        color: #fca5a5;
        border-color: rgba(248, 113, 113, 0.35);
      }
      #${PANE_ID} .rm-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
      #${PANE_ID} .rm-banner {
        font-size: 12.5px;
        padding: 9px 12px;
        border-radius: 10px;
        background: rgba(37, 99, 235, 0.16);
        border: 1px solid rgba(59, 130, 246, 0.38);
        color: #bfdbfe;
      }
      #${PANE_ID} .rm-banner.err {
        background: rgba(239, 68, 68, 0.14);
        border-color: rgba(239, 68, 68, 0.38);
        color: #fecaca;
      }
      /* Stateless CSS-driven tab switching so React's inline styles are never corrupted */
      [data-studio-content="pane"].oa-rm-active > :not(#${PANE_ID}) {
        display: none !important;
      }
      /* Mute native active tab highlight while Resources tab is active */
      [data-studio-nav="rail"].oa-rm-active > button:not(#${NAV_BTN_ID}) {
        background: rgba(255, 255, 255, 0.025) !important;
        border-color: transparent !important;
        color: rgba(226, 232, 240, 0.78) !important;
        box-shadow: none !important;
        outline: none !important;
      }
      [data-studio-nav="rail"].oa-rm-active > button:not(#${NAV_BTN_ID}) > span {
        display: none !important;
      }
      #${NAV_BTN_ID} {
        position: relative;
        width: 100%;
        text-align: left;
        padding: 10px 14px 10px 16px;
        border-radius: 11px;
        border: 1px solid transparent;
        background: rgba(255, 255, 255, 0.025);
        color: rgba(226, 232, 240, 0.78);
        cursor: pointer;
        outline: none;
        box-shadow: none;
        transition: all 0.15s ease;
      }
      #${NAV_BTN_ID}:focus,
      #${NAV_BTN_ID}:focus-visible {
        outline: none;
        box-shadow: none;
      }
      #${NAV_BTN_ID}.oa-rm-selected {
        border-color: rgba(59, 130, 246, 0.75);
        background: rgba(37, 99, 235, 0.24);
        color: #ffffff;
      }
      #${NAV_BTN_ID} .rm-nav-bar {
        display: none;
        position: absolute;
        left: 0;
        top: 8px;
        bottom: 8px;
        width: 3.5px;
        border-radius: 4px;
        background: #60a5fa;
      }
      #${NAV_BTN_ID}.oa-rm-selected .rm-nav-bar {
        display: block;
      }
      #${NAV_BTN_ID} .rm-nav-title {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.25;
      }
      #${NAV_BTN_ID}.oa-rm-selected .rm-nav-title {
        font-weight: 700;
      }
      #${NAV_BTN_ID} .rm-nav-sub {
        font-size: 11px;
        color: rgba(148, 163, 184, 0.65);
        margin-top: 2px;
        line-height: 1.2;
      }
      #${NAV_BTN_ID}.oa-rm-selected .rm-nav-sub {
        color: rgba(147, 197, 253, 0.85);
      }
      /* Prevent browser focus ring box from creating a double glow on native tabs */
      [data-studio-nav="rail"] > button:focus:not(:focus-visible) {
        outline: none;
        box-shadow: none;
      }
    `;
    document.head.appendChild(style);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatMb(mb) {
    if (mb == null || !Number.isFinite(mb)) return "N/A";
    if (mb >= 1024) return (mb / 1024).toFixed(1) + " GB";
    return Math.round(mb) + " MB";
  }

  function renderPane(pane, snapshot, statusMsg, isError) {
    if (typeof window.__oaUnmountHealthDiagnostics === "function") {
      window.__oaUnmountHealthDiagnostics();
    }
    pane.textContent = "";

    const header = el("div", "rm-header");
    const hText = el("div");
    hText.appendChild(el("div", "rm-title", "System & Resources"));
    hText.appendChild(
      el(
        "p",
        "rm-sub",
        "Live GPU & server health diagnostics, recent redacted logs, and optional module extras."
      )
    );
    header.append(hText);
    if (activeSubTab === "modules") {
      const refreshBtn = el("button", "rm-btn", "Refresh");
      refreshBtn.type = "button";
      refreshBtn.onclick = () => loadAndRender(pane);
      header.append(refreshBtn);
    }
    pane.appendChild(header);

    // Sub-tab switcher: Health & Diagnostics | Modules & Extras
    const tabs = el("div", "rm-tabs");
    const diagTab = el(
      "button",
      "rm-tab-btn" + (activeSubTab === "diagnostics" ? " active" : ""),
      "🩺 Health & Diagnostics"
    );
    diagTab.type = "button";
    diagTab.onclick = () => {
      activeSubTab = "diagnostics";
      renderPane(pane, lastSnapshot, null, false);
    };
    const modTab = el(
      "button",
      "rm-tab-btn" + (activeSubTab === "modules" ? " active" : ""),
      "📦 Modules & Extras"
    );
    modTab.type = "button";
    modTab.onclick = () => {
      activeSubTab = "modules";
      loadAndRender(pane);
    };
    tabs.append(diagTab, modTab);
    pane.appendChild(tabs);

    if (activeSubTab === "diagnostics") {
      const host = el("div");
      pane.appendChild(host);
      if (typeof window.__oaMountHealthDiagnostics === "function") {
        window.__oaMountHealthDiagnostics(host);
      } else {
        host.appendChild(el("div", "rm-sub", "Health diagnostics module is loading…"));
      }
      return;
    }

    if (statusMsg) {
      pane.appendChild(el("div", isError ? "rm-banner err" : "rm-banner", statusMsg));
    }

    if (!snapshot) {
      pane.appendChild(el("div", "rm-sub", "Loading module status…"));
      return;
    }

    const grid = el("div", "rm-grid");
    for (const mod of snapshot.modules || []) {
      const card = el("div", mod.enabled ? "rm-card rm-enabled" : "rm-card");

      const top = el("div", "rm-card-top");
      const meta = el("div", "rm-card-meta");
      const nameRow = el("div", "rm-card-name-row");
      nameRow.appendChild(el("span", "rm-card-name", mod.name));
      nameRow.appendChild(el("span", "rm-badge cat", mod.category));
      nameRow.appendChild(
        el("span", mod.enabled ? "rm-badge on" : "rm-badge", mod.enabled ? "Enabled" : "Disabled")
      );
      if (mod.canInstall && !mod.installed) {
        nameRow.appendChild(el("span", "rm-badge", "Packages missing"));
      }
      meta.appendChild(nameRow);
      meta.appendChild(el("div", "rm-desc", mod.description));

      const sw = el("label", "rm-switch");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = Boolean(mod.enabled);
      input.disabled = Boolean(busyModuleId) || (mod.canInstall && !mod.anyInstalled && !mod.enabled);
      input.onchange = async () => {
        const next = input.checked;
        input.disabled = true;
        try {
          await apiFetch("/api/resources/" + encodeURIComponent(mod.id) + "/toggle", {
            method: "POST",
            body: JSON.stringify({ enabled: next }),
          });
          await loadAndRender(
            pane,
            mod.name + " " + (next ? "enabled." : "disabled."),
            false
          );
        } catch (err) {
          input.checked = !next;
          input.disabled = false;
          renderPane(pane, lastSnapshot, "Toggle failed: " + err.message, true);
        }
      };
      sw.append(input, el("span", "rm-slider"));
      top.append(meta, sw);
      card.appendChild(top);

      if (Array.isArray(mod.packages) && mod.packages.length > 0) {
        const pkgs = el("div", "rm-pkgs");
        for (const p of mod.packages) {
          const label = p.installed && p.version ? p.name + " " + p.version : p.name + " (not installed)";
          pkgs.appendChild(el("span", p.installed ? "rm-pkg-pill" : "rm-pkg-pill missing", label));
        }
        card.appendChild(pkgs);

        const actions = el("div", "rm-actions");
        const isBusy = busyModuleId === mod.id || mod.busy;
        if (!mod.installed) {
          const installBtn = el(
            "button",
            "rm-btn primary",
            isBusy ? "Installing…" : "Install Packages"
          );
          installBtn.type = "button";
          installBtn.disabled = Boolean(busyModuleId) || Boolean(mod.busy);
          installBtn.onclick = async () => {
            busyModuleId = mod.id;
            renderPane(pane, lastSnapshot, "Installing packages for " + mod.name + "…", false);
            try {
              await apiFetch("/api/resources/" + encodeURIComponent(mod.id) + "/install", {
                method: "POST",
              });
              busyModuleId = null;
              await loadAndRender(pane, "Installed packages for " + mod.name + ".", false);
            } catch (err) {
              busyModuleId = null;
              renderPane(pane, lastSnapshot, "Install failed: " + err.message, true);
            }
          };
          actions.appendChild(installBtn);
        }
        if (mod.anyInstalled) {
          const uninstallBtn = el(
            "button",
            "rm-btn danger",
            isBusy ? "Working…" : "Uninstall Packages"
          );
          uninstallBtn.type = "button";
          uninstallBtn.disabled = Boolean(busyModuleId) || Boolean(mod.busy);
          uninstallBtn.onclick = async () => {
            if (!window.confirm("Uninstall optional packages for " + mod.name + " and disable it?")) {
              return;
            }
            busyModuleId = mod.id;
            renderPane(pane, lastSnapshot, "Uninstalling packages for " + mod.name + "…", false);
            try {
              await apiFetch("/api/resources/" + encodeURIComponent(mod.id) + "/uninstall", {
                method: "POST",
              });
              busyModuleId = null;
              await loadAndRender(pane, "Uninstalled packages for " + mod.name + ".", false);
            } catch (err) {
              busyModuleId = null;
              renderPane(pane, lastSnapshot, "Uninstall failed: " + err.message, true);
            }
          };
          actions.appendChild(uninstallBtn);
        }
        card.appendChild(actions);
      }

      grid.appendChild(card);
    }
    pane.appendChild(grid);
  }

  async function loadAndRender(pane, statusMsg, isError) {
    renderPane(pane, lastSnapshot, statusMsg, isError);
    try {
      lastSnapshot = await apiFetch("/api/resources", { method: "GET" });
      renderPane(pane, lastSnapshot, statusMsg, isError);
    } catch (err) {
      renderPane(pane, lastSnapshot, "Could not load Resource Manager: " + err.message, true);
    }
  }

  function showResourcePane(rail, contentPane) {
    active = true;
    ensureStyles();

    for (const [cls, pid, bid, sel] of [
      ["oa-vc-active", "oa-vc-content-pane", "oa-vc-nav-btn", "oa-vc-selected"],
      ["oa-rt-active", "oa-rt-pane", "oa-rt-nav-btn", "oa-rt-selected"],
      ["oa-bg-active", "oa-bg-pane", "oa-bg-nav-btn", "oa-bg-selected"],
      ["oa-tp-active", "oa-tp-pane", "oa-tp-nav-btn", "oa-tp-selected"],
    ]) {
      if (rail) rail.classList.remove(cls);
      if (contentPane) contentPane.classList.remove(cls);
      const p = document.getElementById(pid);
      if (p) p.style.display = "none";
      const b = document.getElementById(bid);
      if (b) b.classList.remove(sel);
    }

    if (rail) rail.classList.add("oa-rm-active");
    if (contentPane) contentPane.classList.add("oa-rm-active");

    let pane = document.getElementById(PANE_ID);
    if (!pane && contentPane) {
      pane = document.createElement("div");
      pane.id = PANE_ID;
      contentPane.appendChild(pane);
    }
    if (pane) pane.style.display = "flex";

    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.add("oa-rm-selected");

    if (pane) {
      if (activeSubTab === "diagnostics") {
        renderPane(pane, lastSnapshot, null, false);
      } else {
        loadAndRender(pane);
      }
    }
  }

  function hideResourcePane(rail, contentPane) {
    active = false;
    if (typeof window.__oaUnmountHealthDiagnostics === "function") {
      window.__oaUnmountHealthDiagnostics();
    }
    const pane = document.getElementById(PANE_ID);
    if (pane) pane.style.display = "none";
    const r = rail || document.querySelector('[data-studio-nav="rail"]');
    const cp = contentPane || document.querySelector('[data-studio-content="pane"]');
    if (r) r.classList.remove("oa-rm-active");
    if (cp) cp.classList.remove("oa-rm-active");
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.remove("oa-rm-selected");
  }

  function injectNavButton() {
    const rail = document.querySelector('[data-studio-nav="rail"]');
    const contentPane = document.querySelector('[data-studio-content="pane"]');
    if (!rail || !contentPane) {
      active = false;
      return;
    }
    ensureStyles();

    // Always attach the single delegated click listener on the rail once per modal mount
    if (!rail.dataset.rmRailWired) {
      rail.dataset.rmRailWired = "1";
      rail.addEventListener(
        "click",
        (e) => {
          const targetBtn =
            e.target && e.target.closest ? e.target.closest("button, [role='tab']") : null;
          if (targetBtn && targetBtn.id !== NAV_BTN_ID) {
            hideResourcePane(rail, contentPane);
          }
        },
        true
      );
    }

    // Hide the redundant standalone "About" tab since version + diagnostics now live in System & Resources
    for (const childBtn of Array.from(rail.querySelectorAll("button"))) {
      if (childBtn.id) continue;
      const txt = (childBtn.textContent || "").trim();
      if (txt.includes("Version & Diagnostics") || txt.startsWith("About")) {
        childBtn.style.display = "none";
      }
    }

    if (document.getElementById(NAV_BTN_ID)) return;

    const btn = document.createElement("button");
    btn.id = NAV_BTN_ID;
    btn.type = "button";
    const barSpan = el("span", "rm-nav-bar");
    const titleDiv = el("div", "rm-nav-title", "System & Resources");
    const subDiv = el("div", "rm-nav-sub", "Diagnostics & Modules");
    btn.append(barSpan, titleDiv, subDiv);

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      showResourcePane(rail, contentPane);
    });

    rail.appendChild(btn);
  }

  const observer = new MutationObserver(() => injectNavButton());
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    injectNavButton();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      observer.observe(document.body, { childList: true, subtree: true });
      injectNavButton();
    });
  }
})();

