/* Open Assistant Web Studio — Cross-Platform Custom Voice & Action Commands
 * - Hooks WebSocket `web-command-open-url` events to open http(s) links in a new tab
 * - Injects "Voice Commands" tab in Assistant Studio Settings with live Installed/Not Found
 *   badges, + Add / Edit form, {query} slot support, Toggle, Test, and Delete.
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") {
      return;
    }
  } catch (_) {}

  const NAV_BTN_ID = "oa-vc-nav-btn";
  const PANE_ID = "oa-vc-content-pane";
  const STYLE_ID = "oa-vc-style";
  const RM_BTN_ID = "oa-resource-manager-nav-btn";
  const RM_PANE_ID = "oa-resource-manager-pane";

  let active = false;

  function isSafeHttpUrl(raw) {
    try {
      const u = new URL(String(raw || ""));
      return u.protocol === "https:" || u.protocol === "http:";
    } catch (_) {
      return false;
    }
  }

  // Intercept `web-command-open-url` messages on any client-ws WebSocket
  const NativeWS = window.WebSocket;
  if (typeof NativeWS === "function" && !NativeWS.__oaVcHooked) {
    const WrappedWS = function (url, protocols) {
      const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
      try {
        if (String(url || "").includes("/client-ws")) {
          ws.addEventListener("message", (ev) => {
            if (typeof ev.data !== "string" || !ev.data.includes("web-command-open-url")) return;
            try {
              const msg = JSON.parse(ev.data);
              if (msg && msg.type === "web-command-open-url" && isSafeHttpUrl(msg.url)) {
                window.open(msg.url, "_blank", "noopener,noreferrer");
              }
            } catch (_) {}
          });
        }
      } catch (_) {}
      return ws;
    };
    WrappedWS.prototype = NativeWS.prototype;
    Object.setPrototypeOf(WrappedWS, NativeWS);
    WrappedWS.CONNECTING = NativeWS.CONNECTING;
    WrappedWS.OPEN = NativeWS.OPEN;
    WrappedWS.CLOSING = NativeWS.CLOSING;
    WrappedWS.CLOSED = NativeWS.CLOSED;
    WrappedWS.__oaVcHooked = true;
    window.WebSocket = WrappedWS;
  }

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

  async function apiReq(path, method, body) {
    const headers = {};
    const key = getApiKey();
    if (key) headers.Authorization = "Bearer " + key;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const resp = await fetch(getBaseUrl() + path, {
      method: method || "GET",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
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
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      [data-studio-content="pane"].oa-vc-active > :not(#${PANE_ID}) {
        display: none !important;
      }
      [data-studio-nav="rail"].oa-vc-active > button:not(#${NAV_BTN_ID}) {
        background: rgba(255, 255, 255, 0.025) !important;
        border-color: transparent !important;
        color: rgba(226, 232, 240, 0.78) !important;
        box-shadow: none !important;
      }
      [data-studio-nav="rail"].oa-vc-active > button:not(#${NAV_BTN_ID}) > span {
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
        margin-top: 4px;
        transition: all 0.15s ease;
      }
      #${NAV_BTN_ID}.oa-vc-selected {
        border-color: rgba(59, 130, 246, 0.75);
        background: rgba(37, 99, 235, 0.24);
        color: #ffffff;
      }
      #${NAV_BTN_ID} .vc-bar {
        display: none;
        position: absolute;
        left: 0; top: 8px; bottom: 8px; width: 3.5px;
        border-radius: 4px; background: #60a5fa;
      }
      #${NAV_BTN_ID}.oa-vc-selected .vc-bar { display: block; }
      #${PANE_ID} {
        display: none;
        flex-direction: column;
        gap: 12px;
        color: #f1f5f9;
        font-family: Inter, system-ui, -apple-system, sans-serif;
      }
      #${PANE_ID} .vc-card {
        padding: 12px 14px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(148, 163, 184, 0.18);
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
      }
      #${PANE_ID} .vc-badge {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        margin-left: 6px;
      }
      #${PANE_ID} .vc-badge.ok { background: rgba(34, 197, 94, 0.18); color: #86efac; }
      #${PANE_ID} .vc-badge.miss { background: rgba(245, 158, 11, 0.2); color: #fde68a; }
      #${PANE_ID} .vc-badge.type { background: rgba(59, 130, 246, 0.2); color: #93c5fd; }
      #${PANE_ID} .vc-btn {
        padding: 5px 10px;
        border-radius: 8px;
        border: 1px solid rgba(148, 163, 184, 0.28);
        background: rgba(255, 255, 255, 0.06);
        color: #e2e8f0;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      #${PANE_ID} .vc-btn.primary {
        background: rgba(37, 99, 235, 0.35);
        border-color: rgba(96, 165, 250, 0.6);
        color: #fff;
      }
      #${PANE_ID} .vc-input, #${PANE_ID} .vc-select {
        width: 100%;
        box-sizing: border-box;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 8px;
        color: #f8fafc;
        padding: 7px 10px;
        font-size: 12.5px;
        margin-top: 4px;
      }
    `;
    document.head.appendChild(st);
  }

  function renderCommandPane(pane) {
    pane.textContent = "";
    const top = document.createElement("div");
    top.style.cssText = "display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;";
    const hWrap = document.createElement("div");
    const h2 = document.createElement("div");
    h2.style.cssText = "font-size:18px;font-weight:700;";
    h2.textContent = "🎙 Custom Voice & Action Commands";
    const hint = document.createElement("div");
    hint.style.cssText = "font-size:12px;color:#94a3b8;margin-top:2px;";
    hint.textContent =
      'Say or type triggers like "Hana, please open Chrome" or "search YouTube for {query}". Works across Windows, Linux, Web Studio & Desktop Companion.';
    hWrap.append(h2, hint);

    const btnWrap = document.createElement("div");
    btnWrap.style.cssText = "display:flex;gap:6px;";
    const addToggleBtn = document.createElement("button");
    addToggleBtn.className = "vc-btn primary";
    addToggleBtn.textContent = "+ New Command";
    const refreshBtn = document.createElement("button");
    refreshBtn.className = "vc-btn";
    refreshBtn.textContent = "Refresh";
    btnWrap.append(addToggleBtn, refreshBtn);
    top.append(hWrap, btnWrap);

    const statusBar = document.createElement("div");
    statusBar.style.cssText = "font-size:12px;color:#93c5fd;min-height:16px;";

    const formBox = document.createElement("div");
    formBox.className = "vc-card";
    formBox.style.cssText = "display:none;flex-direction:column;gap:8px;";

    const mkField = (label, el) => {
      const l = document.createElement("label");
      l.style.cssText = "display:block;font-size:12px;color:#cbd5e1;font-weight:600;width:100%;";
      l.textContent = label;
      l.appendChild(el);
      return l;
    };

    const fName = Object.assign(document.createElement("input"), {
      className: "vc-input",
      placeholder: "e.g. Spotify or Wikipedia Search",
    });
    const fTriggers = Object.assign(document.createElement("input"), {
      className: "vc-input",
      placeholder: "Comma-separated: open spotify, launch spotify (or search wiki for {query})",
    });
    const fType = document.createElement("select");
    fType.className = "vc-select";
    for (const [val, txt] of [
      ["launch_app", "Launch Desktop App (Windows & Linux)"],
      ["open_url", "Open Web URL / {query} Search"],
      ["media_control", "Media Control (Play/Pause/Next/Mute)"],
      ["assistant_action", "Run Bubble Slash Command (e.g. /timer 25m)"],
    ]) {
      const o = document.createElement("option");
      o.value = val;
      o.textContent = txt;
      fType.appendChild(o);
    }
    const fWin = Object.assign(document.createElement("input"), {
      className: "vc-input",
      placeholder: "Windows target (e.g. spotify.exe or C:\\path\\app.exe)",
    });
    const fLin = Object.assign(document.createElement("input"), {
      className: "vc-input",
      placeholder: "Linux target (e.g. spotify, google-chrome, code)",
    });
    const fUrl = Object.assign(document.createElement("input"), {
      className: "vc-input",
      placeholder: "https://en.wikipedia.org/wiki/Special:Search?search={query}",
    });
    const fMedia = document.createElement("select");
    fMedia.className = "vc-select";
    for (const m of ["play_pause", "next", "previous", "mute"]) {
      const o = document.createElement("option");
      o.value = m;
      o.textContent = m;
      fMedia.appendChild(o);
    }
    const fSlash = Object.assign(document.createElement("input"), {
      className: "vc-input",
      placeholder: "/timer 25m Deep Work",
    });
    const fReply = Object.assign(document.createElement("input"), {
      className: "vc-input",
      placeholder: "Hana's spoken reply (e.g. Opening Spotify for you!)",
    });

    const wWin = mkField("Windows Executable / Alias", fWin);
    const wLin = mkField("Linux Executable / Alias", fLin);
    const wUrl = mkField("Target HTTPS URL", fUrl);
    const wMedia = mkField("Media Action", fMedia);
    const wSlash = mkField("Bubble Slash Command", fSlash);

    const syncFormFields = () => {
      const t = fType.value;
      wWin.style.display = t === "launch_app" ? "block" : "none";
      wLin.style.display = t === "launch_app" ? "block" : "none";
      wUrl.style.display = t === "open_url" ? "block" : "none";
      wMedia.style.display = t === "media_control" ? "block" : "none";
      wSlash.style.display = t === "assistant_action" ? "block" : "none";
    };
    fType.addEventListener("change", syncFormFields);
    syncFormFields();

    const saveBtn = document.createElement("button");
    saveBtn.className = "vc-btn primary";
    saveBtn.textContent = "Save Command";
    formBox.append(
      mkField("Command Name", fName),
      mkField("Voice / Text Triggers (comma-separated)", fTriggers),
      mkField("Action Type", fType),
      wWin,
      wLin,
      wUrl,
      wMedia,
      wSlash,
      mkField("Spoken Reply", fReply),
      saveBtn
    );

    addToggleBtn.addEventListener("click", () => {
      formBox.style.display = formBox.style.display === "none" ? "flex" : "none";
    });

    const listBox = document.createElement("div");
    listBox.style.cssText = "display:flex;flex-direction:column;gap:8px;";

    async function loadCommands() {
      statusBar.textContent = "Loading commands…";
      try {
        const res = await apiReq("/api/commands", "GET");
        statusBar.textContent = "";
        listBox.textContent = "";
        const cmds = Array.isArray(res?.commands) ? res.commands : [];
        for (const cmd of cmds) {
          const card = document.createElement("div");
          card.className = "vc-card";

          const left = document.createElement("div");
          const titleLine = document.createElement("div");
          titleLine.style.cssText = "font-weight:700;font-size:14px;";
          titleLine.textContent = cmd.name;

          const typeBadge = document.createElement("span");
          typeBadge.className = "vc-badge type";
          typeBadge.textContent = cmd.action_type;
          titleLine.appendChild(typeBadge);

          if (cmd.action_type === "launch_app") {
            const inst = cmd.availability?.installed;
            const b = document.createElement("span");
            b.className = "vc-badge " + (inst ? "ok" : "miss");
            b.textContent = inst ? "Installed ✓" : "Not Found ⚠";
            if (cmd.availability?.resolved_path) b.title = cmd.availability.resolved_path;
            titleLine.appendChild(b);
          }

          const trigLine = document.createElement("div");
          trigLine.style.cssText = "font-size:12px;color:#cbd5e1;margin-top:4px;";
          trigLine.textContent = "Triggers: " + (cmd.triggers || []).map((t) => `"${t}"`).join(", ");

          const targetLine = document.createElement("div");
          targetLine.style.cssText = "font-size:11.5px;color:#94a3b8;margin-top:3px;";
          if (cmd.action_type === "launch_app") {
            targetLine.textContent = `Win: ${cmd.target?.windows || "—"} · Linux: ${cmd.target?.linux || "—"}`;
          } else if (cmd.action_type === "open_url") {
            targetLine.textContent = `URL: ${cmd.target?.url || ""}`;
          } else if (cmd.action_type === "media_control") {
            targetLine.textContent = `Media: ${cmd.target?.media_action || ""}`;
          } else {
            targetLine.textContent = `Action: ${cmd.target?.slash_command || ""}`;
          }

          left.append(titleLine, trigLine, targetLine);

          const right = document.createElement("div");
          right.style.cssText = "display:flex;gap:6px;align-items:center;flex-wrap:wrap;";

          const toggleBtn = document.createElement("button");
          toggleBtn.className = "vc-btn" + (cmd.enabled ? " primary" : "");
          toggleBtn.textContent = cmd.enabled ? "Enabled" : "Off";
          toggleBtn.addEventListener("click", async () => {
            try {
              await apiReq(`/api/commands/${encodeURIComponent(cmd.id)}`, "PUT", {
                enabled: !cmd.enabled,
              });
              loadCommands();
            } catch (err) {
              statusBar.textContent = "Toggle failed: " + err.message;
            }
          });

          const testBtn = document.createElement("button");
          testBtn.className = "vc-btn";
          testBtn.textContent = "▶ Test";
          testBtn.addEventListener("click", async () => {
            try {
              const r = await apiReq(`/api/commands/${encodeURIComponent(cmd.id)}/test`, "POST", {});
              if (r?.resolved_url && isSafeHttpUrl(r.resolved_url)) {
                window.open(r.resolved_url, "_blank", "noopener,noreferrer");
              }
              statusBar.textContent = r?.spoken_reply || "Executed.";
            } catch (err) {
              statusBar.textContent = "Test failed: " + err.message;
            }
          });

          const delBtn = document.createElement("button");
          delBtn.className = "vc-btn";
          delBtn.textContent = "🗑";
          delBtn.addEventListener("click", async () => {
            try {
              await apiReq(`/api/commands/${encodeURIComponent(cmd.id)}`, "DELETE");
              loadCommands();
            } catch (err) {
              statusBar.textContent = "Delete failed: " + err.message;
            }
          });

          right.append(toggleBtn, testBtn, delBtn);
          card.append(left, right);
          listBox.appendChild(card);
        }
      } catch (err) {
        statusBar.textContent = "Failed to load commands: " + err.message;
      }
    }

    saveBtn.addEventListener("click", async () => {
      const triggers = fTriggers.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const action_type = fType.value;
      const hasQuery = triggers.some((t) => t.toLowerCase().includes("{query}"));
      const payload = {
        name: fName.value.trim(),
        triggers,
        match_mode: hasQuery ? "prefix" : "contains",
        action_type,
        reply_text: fReply.value.trim(),
        target: {
          windows: action_type === "launch_app" ? fWin.value.trim() : "",
          linux: action_type === "launch_app" ? fLin.value.trim() : "",
          url: action_type === "open_url" ? fUrl.value.trim() : "",
          media_action: action_type === "media_control" ? fMedia.value : "",
          slash_command: action_type === "assistant_action" ? fSlash.value.trim() : "",
        },
      };
      try {
        await apiReq("/api/commands", "POST", payload);
        fName.value = "";
        fTriggers.value = "";
        fWin.value = "";
        fLin.value = "";
        fUrl.value = "";
        fSlash.value = "";
        fReply.value = "";
        formBox.style.display = "none";
        statusBar.textContent = "✓ Saved command!";
        loadCommands();
      } catch (err) {
        statusBar.textContent = "Save failed: " + err.message;
      }
    });

    refreshBtn.addEventListener("click", loadCommands);
    pane.append(top, statusBar, formBox, listBox);
    loadCommands();
  }

  function showPane(rail, contentPane) {
    active = true;
    ensureStyles();
    // Deactivate Resource Manager tab cleanly if it was open
    rail.classList.remove("oa-rm-active");
    contentPane.classList.remove("oa-rm-active");
    const rmPane = document.getElementById(RM_PANE_ID);
    if (rmPane) rmPane.style.display = "none";
    const rmBtn = document.getElementById(RM_BTN_ID);
    if (rmBtn) rmBtn.classList.remove("oa-rm-selected");

    rail.classList.add("oa-vc-active");
    contentPane.classList.add("oa-vc-active");

    let pane = document.getElementById(PANE_ID);
    if (!pane) {
      pane = document.createElement("div");
      pane.id = PANE_ID;
      contentPane.appendChild(pane);
    }
    pane.style.display = "flex";
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.add("oa-vc-selected");
    renderCommandPane(pane);
  }

  function hidePane(rail, contentPane) {
    if (!active) return;
    active = false;
    const pane = document.getElementById(PANE_ID);
    if (pane) pane.style.display = "none";
    if (rail) rail.classList.remove("oa-vc-active");
    if (contentPane) contentPane.classList.remove("oa-vc-active");
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.remove("oa-vc-selected");
  }

  function injectNav() {
    const rail = document.querySelector('[data-studio-nav="rail"]');
    const contentPane = document.querySelector('[data-studio-content="pane"]');
    if (!rail || !contentPane) {
      active = false;
      return;
    }
    ensureStyles();

    if (!rail.dataset.vcRailWired) {
      rail.dataset.vcRailWired = "1";
      rail.addEventListener(
        "click",
        (e) => {
          const targetBtn =
            e.target && e.target.closest ? e.target.closest("button, [role='tab']") : null;
          if (targetBtn && targetBtn.id !== NAV_BTN_ID) {
            hidePane(rail, contentPane);
          }
        },
        true
      );
    }

    if (document.getElementById(NAV_BTN_ID)) return;

    const btn = document.createElement("button");
    btn.id = NAV_BTN_ID;
    btn.type = "button";
    const bar = document.createElement("span");
    bar.className = "vc-bar";
    const t = document.createElement("div");
    t.style.cssText = "font-size:13px;font-weight:600;line-height:1.25;";
    t.textContent = "Voice Commands";
    const s = document.createElement("div");
    s.style.cssText = "font-size:11px;color:rgba(148,163,184,0.65);margin-top:2px;line-height:1.2;";
    s.textContent = "Apps & Web Actions";
    btn.append(bar, t, s);

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      showPane(rail, contentPane);
    });

    rail.appendChild(btn);
  }

  const obs = new MutationObserver(() => injectNav());
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    injectNav();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      obs.observe(document.body, { childList: true, subtree: true });
      injectNav();
    });
  }
})();

