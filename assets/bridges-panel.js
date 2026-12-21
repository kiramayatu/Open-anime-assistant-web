/* Open Assistant Web Studio — Bot Bridges (Telegram & Discord) Settings Panel
 * Injects a dedicated "Bot Bridges" tab into Assistant Studio Settings with
 * independent ON/OFF switches, encrypted token storage, fail-closed Owner ID
 * allowlists, and step-by-step setup guides.
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") return;
  } catch (_) {}

  const NAV_BTN_ID = "oa-bg-nav-btn";
  const PANE_ID = "oa-bg-pane";
  const STYLE_ID = "oa-bg-style";
  let active = false;

  function getApiKey() {
    try {
      const raw = localStorage.getItem("assistantApiKey") || localStorage.getItem("vtuberApiKey") || "";
      return String(raw).trim().replace(/^['"]+|['"]+$/g, "");
    } catch (_) {
      return "";
    }
  }

  function getBaseUrl() {
    return typeof window.__olvResolveBaseUrl === "function" ? window.__olvResolveBaseUrl() : window.location.origin;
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
    const text = await resp.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) {}
    if (!resp.ok) throw new Error((data && data.detail) || `HTTP ${resp.status}`);
    return data;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      [data-studio-nav="rail"].oa-bg-active > button:not(#${NAV_BTN_ID}) {
        background: rgba(255,255,255,0.025) !important;
        border-color: transparent !important;
        box-shadow: none !important;
        color: rgba(226,232,240,0.78) !important;
      }
      [data-studio-content="pane"].oa-bg-active > :not(#${PANE_ID}) {
        display: none !important;
      }
      #${NAV_BTN_ID} {
        position: relative; width: 100%; text-align: left;
        padding: 10px 14px 10px 16px; border-radius: 11px;
        border: 1px solid transparent; background: rgba(255,255,255,0.025);
        color: rgba(226,232,240,0.78); cursor: pointer; margin-top: 4px;
      }
      #${NAV_BTN_ID}:hover { background: rgba(255,255,255,0.07); }
      #${NAV_BTN_ID}.oa-bg-selected {
        background: linear-gradient(135deg, rgba(59,130,246,0.22), rgba(37,99,235,0.14)) !important;
        border: 1px solid rgba(96,165,250,0.55) !important;
        color: #f8fafc !important;
      }
      #${PANE_ID} { display: none; flex-direction: column; gap: 14px; color: #e2e8f0; }
      .bg-card {
        border: 1px solid rgba(148,163,184,0.22); background: rgba(15,23,42,0.75);
        border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px;
      }
      .bg-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .bg-pill {
        display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px;
        border-radius: 999px; font-size: 11px; font-weight: 700;
      }
      .bg-pill.ok { background: rgba(34,197,94,0.16); color: #86efac; border: 1px solid rgba(74,222,128,0.4); }
      .bg-pill.err { background: rgba(239,68,68,0.16); color: #fca5a5; border: 1px solid rgba(248,113,113,0.4); }
      .bg-pill.off { background: rgba(148,163,184,0.14); color: #cbd5e1; border: 1px solid rgba(148,163,184,0.3); }
      .bg-btn {
        padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.3);
        background: rgba(30,41,59,0.85); color: #e2e8f0; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      .bg-btn:hover { background: rgba(51,65,85,0.95); }
      .bg-btn.primary { background: #2563eb; border-color: #3b82f6; color: #fff; }
      .bg-btn.primary:hover { background: #1d4ed8; }
      .bg-btn.danger { border-color: rgba(239,68,68,0.5); color: #fca5a5; }
      .bg-in {
        width: 100%; background: rgba(15,23,42,0.95); border: 1px solid rgba(148,163,184,0.28);
        border-radius: 8px; padding: 7px 10px; color: #f8fafc; font-size: 12.5px; font-family: inherit;
        box-sizing: border-box;
      }
      .bg-label { font-size: 12px; font-weight: 600; color: #cbd5e1; margin-bottom: 4px; display: block; }
      .bg-hint { font-size: 11px; color: #94a3b8; margin-top: 3px; line-height: 1.4; }
      .bg-guide {
        border: 1px solid rgba(96,165,250,0.25); background: rgba(2,6,23,0.55);
        border-radius: 9px; padding: 10px 12px; font-size: 12px; color: #cbd5e1;
      }
      .bg-guide summary { cursor: pointer; font-weight: 600; color: #93c5fd; user-select: none; }
      .bg-guide ol { margin: 8px 0 0 18px; padding: 0; display: flex; flex-direction: column; gap: 5px; line-height: 1.45; }
      .bg-chk { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #e2e8f0; cursor: pointer; }
      .bg-msg { font-size: 12px; min-height: 16px; }
    `;
    document.head.appendChild(st);
  }

  function makeGuide(title, steps) {
    const det = document.createElement("details");
    det.className = "bg-guide";
    const sum = document.createElement("summary");
    sum.textContent = title;
    const ol = document.createElement("ol");
    for (const s of steps) {
      const li = document.createElement("li");
      li.textContent = s;
      ol.appendChild(li);
    }
    det.append(sum, ol);
    return det;
  }

  function makeToggle(labelText, checked) {
    const lbl = document.createElement("label");
    lbl.className = "bg-chk";
    const inp = document.createElement("input");
    inp.type = "checkbox";
    inp.checked = Boolean(checked);
    const sp = document.createElement("span");
    sp.textContent = labelText;
    lbl.append(inp, sp);
    return { lbl, inp };
  }

  function buildStatusPill(st) {
    const pill = document.createElement("span");
    if (!st || !st.enabled) {
      pill.className = "bg-pill off";
      pill.textContent = "⚪ Stopped";
    } else if (st.connected) {
      pill.className = "bg-pill ok";
      const uname = st.bot_username ? ` (${st.bot_username})` : "";
      pill.textContent = `🟢 Online${uname}`;
    } else {
      pill.className = "bg-pill err";
      pill.textContent = "🔴 Attention needed";
    }
    return pill;
  }

  function renderBridgeCard({
    platform,
    title,
    subtitle,
    cfg,
    st,
    guideTitle,
    guideSteps,
    onReload,
  }) {
    const card = document.createElement("div");
    card.className = "bg-card";

    // Header
    const head = document.createElement("div");
    head.className = "bg-row";
    const titleWrap = document.createElement("div");
    const h = document.createElement("div");
    h.style.cssText = "font-size:15px;font-weight:700;";
    h.textContent = title;
    const sub = document.createElement("div");
    sub.style.cssText = "font-size:11.5px;color:#94a3b8;margin-top:2px;";
    sub.textContent = subtitle;
    titleWrap.append(h, sub);

    const rightHead = document.createElement("div");
    rightHead.className = "bg-row";
    const pill = buildStatusPill(st);
    const enabledToggle = makeToggle("Enable", cfg.enabled);
    enabledToggle.lbl.style.fontWeight = "700";
    rightHead.append(pill, enabledToggle.lbl);
    head.append(titleWrap, rightHead);
    card.appendChild(head);

    // Error / missing package banner
    if (st && st.last_error) {
      const errBox = document.createElement("div");
      errBox.style.cssText =
        "font-size:12px;color:#fca5a5;background:rgba(239,68,68,0.12);border:1px solid rgba(248,113,113,0.35);border-radius:8px;padding:7px 10px;";
      errBox.textContent = "⚠️ " + st.last_error;
      card.appendChild(errBox);
    }
    if (platform === "discord" && st && st.installed === false) {
      const depBox = document.createElement("div");
      depBox.style.cssText =
        "font-size:12px;color:#fde68a;background:rgba(245,158,11,0.12);border:1px solid rgba(251,191,36,0.35);border-radius:8px;padding:7px 10px;";
      depBox.textContent =
        "📦 Optional dependency `discord.py` is not installed yet. Run `.venv/bin/pip install discord.py` in your server terminal, then enable Discord here.";
      card.appendChild(depBox);
    }

    // Collapsible Setup Guide
    card.appendChild(makeGuide(guideTitle, guideSteps));

    // Token input
    const tokWrap = document.createElement("div");
    const tokLbl = document.createElement("label");
    tokLbl.className = "bg-label";
    tokLbl.textContent = "Bot Token ";
    if (cfg.has_token) {
      const savedPill = document.createElement("span");
      savedPill.className = "bg-pill ok";
      savedPill.style.marginLeft = "6px";
      savedPill.textContent = "✓ Saved & Encrypted";
      tokLbl.appendChild(savedPill);
    }
    const tokIn = document.createElement("input");
    tokIn.type = "password";
    tokIn.className = "bg-in";
    tokIn.autocomplete = "off";
    tokIn.placeholder = cfg.has_token
      ? "Token already saved securely — leave blank to keep, or paste a new token to replace"
      : platform === "telegram"
        ? "Paste token from @BotFather (e.g. 123456:ABC-DEF...)"
        : "Paste Bot Token from Discord Developer Portal";
    tokWrap.append(tokLbl, tokIn);
    card.appendChild(tokWrap);

    // Allowed Owner User IDs
    const uidWrap = document.createElement("div");
    const uidLbl = document.createElement("label");
    uidLbl.className = "bg-label";
    uidLbl.textContent = "Allowed Owner User IDs (required — fail-closed security)";
    const uidIn = document.createElement("input");
    uidIn.type = "text";
    uidIn.className = "bg-in";
    uidIn.value = (cfg.allowed_user_ids || []).join(", ");
    uidIn.placeholder = platform === "telegram" ? "e.g. 123456789" : "e.g. 987654321012345678";
    const uidHint = document.createElement("div");
    uidHint.className = "bg-hint";
    uidHint.textContent =
      "Comma-separated numeric IDs. The bot refuses to start if empty and silently ignores anyone not on this list.";
    uidWrap.append(uidLbl, uidIn, uidHint);
    card.appendChild(uidWrap);

    // Discord optional channel allowlist
    let chIn = null;
    if (platform === "discord") {
      const chWrap = document.createElement("div");
      const chLbl = document.createElement("label");
      chLbl.className = "bg-label";
      chLbl.textContent = "Allowed Server Channel IDs (optional)";
      chIn = document.createElement("input");
      chIn.type = "text";
      chIn.className = "bg-in";
      chIn.value = (cfg.allowed_channel_ids || []).join(", ");
      chIn.placeholder = "Paste a Channel ID (e.g. #general) to chat there without @tagging; blank = DMs or @mention";
      chWrap.append(chLbl, chIn);
      card.appendChild(chWrap);
    }

    // Feature toggles
    const optRow = document.createElement("div");
    optRow.className = "bg-row";
    optRow.style.justifyContent = "flex-start";
    optRow.style.gap = "16px";
    let voiceTog = null;
    if (platform === "telegram") {
      voiceTog = makeToggle("Voice Note Replies (TTS)", cfg.reply_with_voice);
      optRow.appendChild(voiceTog.lbl);
    }
    const proTog = makeToggle("Forward Proactive Routines", cfg.proactive_dm_enabled);
    const outTog = makeToggle("Server Outage Alerts", cfg.outage_alerts_enabled);
    optRow.append(proTog.lbl, outTog.lbl);
    card.appendChild(optRow);

    // Feedback line & Action buttons
    const msgLine = document.createElement("div");
    msgLine.className = "bg-msg";

    const btnRow = document.createElement("div");
    btnRow.className = "bg-row";
    btnRow.style.justifyContent = "flex-start";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "bg-btn primary";
    saveBtn.textContent = "💾 Save & Apply";

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "bg-btn";
    testBtn.textContent = "📨 Send Test DM";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "bg-btn danger";
    clearBtn.textContent = "Clear Token";
    clearBtn.style.display = cfg.has_token ? "inline-flex" : "none";

    saveBtn.addEventListener("click", async () => {
      msgLine.style.color = "#93c5fd";
      msgLine.textContent = "Saving & applying...";
      const patch = {
        enabled: enabledToggle.inp.checked,
        allowed_user_ids: uidIn.value,
        proactive_dm_enabled: proTog.inp.checked,
        outage_alerts_enabled: outTog.inp.checked,
      };
      if (tokIn.value.trim()) patch.bot_token = tokIn.value.trim();
      if (voiceTog) patch.reply_with_voice = voiceTog.inp.checked;
      if (chIn) patch.allowed_channel_ids = chIn.value;

      try {
        const body = {};
        body[platform] = patch;
        await apiReq("/api/bridges/config", "PUT", body);
        msgLine.style.color = "#86efac";
        msgLine.textContent = "✅ Saved! Refreshing live status...";
        setTimeout(() => onReload(), 600);
      } catch (err) {
        msgLine.style.color = "#fca5a5";
        msgLine.textContent = "❌ " + (err && err.message ? err.message : "Save failed");
      }
    });

    testBtn.addEventListener("click", async () => {
      msgLine.style.color = "#93c5fd";
      msgLine.textContent = "Testing connection & sending test DM...";
      try {
        const res = await apiReq("/api/bridges/test", "POST", { platform });
        if (res && res.ok) {
          msgLine.style.color = "#86efac";
          msgLine.textContent = `✅ Connected as ${res.bot_username || platform} — test DM sent to ${res.sent_to}!`;
        } else {
          msgLine.style.color = "#fca5a5";
          msgLine.textContent = "⚠️ " + ((res && res.error) || "Test failed");
        }
      } catch (err) {
        msgLine.style.color = "#fca5a5";
        msgLine.textContent = "❌ " + (err && err.message ? err.message : "Test failed");
      }
    });

    clearBtn.addEventListener("click", async () => {
      try {
        const body = {};
        body[platform] = { clear_token: true, enabled: false };
        await apiReq("/api/bridges/config", "PUT", body);
        onReload();
      } catch (err) {
        msgLine.style.color = "#fca5a5";
        msgLine.textContent = "❌ " + (err && err.message ? err.message : "Clear failed");
      }
    });

    btnRow.append(saveBtn, testBtn, clearBtn);
    card.append(btnRow, msgLine);
    return card;
  }

  async function renderPane(pane) {
    pane.textContent = "";

    const top = document.createElement("div");
    top.className = "bg-row";
    const hdr = document.createElement("div");
    const h = document.createElement("div");
    h.style.cssText = "font-size:17px;font-weight:700;";
    h.textContent = "🤖 Bot Bridges — Telegram & Discord";
    const sub = document.createElement("div");
    sub.style.cssText = "font-size:12px;color:#94a3b8;margin-top:2px;";
    sub.textContent =
      "Chat with Hana remotely over outbound-only connections (zero open ports, OFF by default, encrypted tokens).";
    hdr.append(h, sub);

    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "bg-btn";
    refreshBtn.textContent = "↻ Refresh Status";
    refreshBtn.addEventListener("click", () => renderPane(pane));
    top.append(hdr, refreshBtn);
    pane.appendChild(top);

    const cmdBar = document.createElement("div");
    cmdBar.style.cssText =
      "font-size:11.5px;color:#cbd5e1;background:rgba(15,23,42,0.6);border:1px solid rgba(148,163,184,0.2);border-radius:9px;padding:8px 12px;";
    cmdBar.textContent =
      "💬 Supported Bot Commands:  /join & /leave (Discord Voice Chat) · /health (GPU & server status) · /status · /new · /verify <question> · /voice on|off (Telegram) · /help";
    pane.appendChild(cmdBar);

    const bodyWrap = document.createElement("div");
    bodyWrap.style.cssText = "display:flex;flex-direction:column;gap:14px;";
    const loading = document.createElement("div");
    loading.style.cssText = "font-size:12px;color:#94a3b8;";
    loading.textContent = "Loading bridge configuration...";
    bodyWrap.appendChild(loading);
    pane.appendChild(bodyWrap);

    try {
      const data = await apiReq("/api/bridges/config", "GET");
      bodyWrap.textContent = "";

      const tgCard = renderBridgeCard({
        platform: "telegram",
        title: "✈️ Telegram Bot",
        subtitle: "Long-polling (no extra packages) · Text, Photo Vision, Voice Notes In/Out & Proactive DMs",
        cfg: (data.config && data.config.telegram) || {},
        st: (data.status && data.status.telegram) || {},
        guideTitle: "📖 How to set up your Telegram Bot (3 minutes)",
        guideSteps: [
          "Open Telegram and message @BotFather, then send /newbot and follow the prompts to choose a name & username.",
          "Copy the HTTP API Bot Token that @BotFather gives you and paste it into 'Bot Token' below.",
          "Message @userinfobot in Telegram to get your numeric User ID, and paste it into 'Allowed Owner User IDs'.",
          "Open a chat with your new bot in Telegram and tap Start (/start) so it has permission to message you.",
          "Toggle 'Enable' ON, click 'Save & Apply', then click 'Send Test DM' to verify!",
        ],
        onReload: () => renderPane(pane),
      });

      const dcCard = renderBridgeCard({
        platform: "discord",
        title: "🎮 Discord Bot",
        subtitle: "Gateway WebSocket (optional discord.py) · DMs & @mentions, Image Vision, Audio & Proactive DMs",
        cfg: (data.config && data.config.discord) || {},
        st: (data.status && data.status.discord) || {},
        guideTitle: "📖 How to set up your Discord Bot (4 minutes)",
        guideSteps: [
          "Open the Discord Developer Portal (discord.com/developers/applications) and click 'New Application'.",
          "Go to the 'Bot' tab → click 'Reset Token' → copy the Bot Token into 'Bot Token' below.",
          "Scroll down on the 'Bot' tab and enable 'Message Content Intent' under Privileged Gateway Intents, then Save.",
          "Go to 'OAuth2 → URL Generator' → select 'bot' scope + Send Messages, Attach Files, Read Message History → open the generated URL to invite the bot to a private server.",
          "In Discord Settings → Advanced, turn on 'Developer Mode', right-click your own profile → 'Copy User ID', and paste it into 'Allowed Owner User IDs'.",
          "Toggle 'Enable' ON, click 'Save & Apply', then click 'Send Test DM' to verify!",
        ],
        onReload: () => renderPane(pane),
      });

      bodyWrap.append(tgCard, dcCard);
    } catch (err) {
      bodyWrap.textContent = "";
      const eBox = document.createElement("div");
      eBox.style.cssText = "font-size:12px;color:#fca5a5;";
      eBox.textContent = "Failed to load Bot Bridges config: " + (err && err.message ? err.message : "unknown error");
      bodyWrap.appendChild(eBox);
    }
  }

  function showPane(rail, contentPane) {
    active = true;
    ensureStyles();
    for (const [cls, pid, bid, sel] of [
      ["oa-rm-active", "oa-rm-pane", "oa-rm-nav-btn", "oa-rm-selected"],
      ["oa-vc-active", "oa-vc-pane", "oa-vc-nav-btn", "oa-vc-selected"],
      ["oa-rt-active", "oa-rt-pane", "oa-rt-nav-btn", "oa-rt-selected"],
      ["oa-tp-active", "oa-tp-pane", "oa-tp-nav-btn", "oa-tp-selected"],
    ]) {
      rail.classList.remove(cls);
      contentPane.classList.remove(cls);
      const p = document.getElementById(pid);
      if (p) p.style.display = "none";
      const b = document.getElementById(bid);
      if (b) b.classList.remove(sel);
    }
    rail.classList.add("oa-bg-active");
    contentPane.classList.add("oa-bg-active");
    let pane = document.getElementById(PANE_ID);
    if (!pane) {
      pane = document.createElement("div");
      pane.id = PANE_ID;
      contentPane.appendChild(pane);
    }
    pane.style.display = "flex";
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.add("oa-bg-selected");
    renderPane(pane);
  }

  function hidePane(rail, contentPane) {
    if (!active) return;
    active = false;
    const pane = document.getElementById(PANE_ID);
    if (pane) pane.style.display = "none";
    if (rail) rail.classList.remove("oa-bg-active");
    if (contentPane) contentPane.classList.remove("oa-bg-active");
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.remove("oa-bg-selected");
  }

  function injectNav() {
    const rail = document.querySelector('[data-studio-nav="rail"]');
    const contentPane = document.querySelector('[data-studio-content="pane"]');
    if (!rail || !contentPane) {
      active = false;
      return;
    }
    ensureStyles();
    if (!rail.dataset.bgRailWired) {
      rail.dataset.bgRailWired = "1";
      rail.addEventListener(
        "click",
        (e) => {
          const targetBtn = e.target && e.target.closest ? e.target.closest("button, [role='tab']") : null;
          if (targetBtn && targetBtn.id !== NAV_BTN_ID) hidePane(rail, contentPane);
        },
        true,
      );
    }
    if (document.getElementById(NAV_BTN_ID)) return;

    const btn = document.createElement("button");
    btn.id = NAV_BTN_ID;
    btn.type = "button";
    const t = document.createElement("div");
    t.style.cssText = "font-size:13px;font-weight:600;line-height:1.25;";
    t.textContent = "Bot Bridges";
    const s = document.createElement("div");
    s.style.cssText = "font-size:11px;color:rgba(148,163,184,0.65);margin-top:2px;line-height:1.2;";
    s.textContent = "Telegram & Discord Bots";
    btn.append(t, s);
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
