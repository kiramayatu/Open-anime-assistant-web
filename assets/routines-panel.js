/* Open Assistant Web Studio — Scheduled Daily Routines & Briefings Panel
 * Injects a "Routines" tab into Assistant Studio Settings for configuring
 * Morning Briefings, Evening Recaps, and custom scheduled automations.
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") return;
  } catch (_) {}

  const NAV_BTN_ID = "oa-rt-nav-btn";
  const PANE_ID = "oa-rt-pane";
  const STYLE_ID = "oa-rt-style";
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
      [data-studio-nav="rail"].oa-rt-active > button:not(#${NAV_BTN_ID}) {
        background: rgba(255,255,255,0.025) !important;
        border-color: transparent !important;
        box-shadow: none !important;
        color: rgba(226,232,240,0.78) !important;
      }
      [data-studio-content="pane"].oa-rt-active > :not(#${PANE_ID}) {
        display: none !important;
      }
      #${NAV_BTN_ID} {
        position: relative; width: 100%; text-align: left;
        padding: 10px 14px 10px 16px; border-radius: 11px;
        border: 1px solid transparent; background: rgba(255,255,255,0.025);
        color: rgba(226,232,240,0.78); cursor: pointer; margin-top: 4px;
      }
      #${NAV_BTN_ID}:hover { background: rgba(255,255,255,0.07); }
      #${NAV_BTN_ID}.oa-rt-selected {
        background: linear-gradient(135deg, rgba(59,130,246,0.22), rgba(37,99,235,0.14)) !important;
        border: 1px solid rgba(96,165,250,0.55) !important;
        color: #f8fafc !important;
      }
      #${PANE_ID} { display: none; flex-direction: column; gap: 14px; color: #e2e8f0; }
      .rt-card {
        border: 1px solid rgba(148,163,184,0.22); background: rgba(15,23,42,0.72);
        border-radius: 12px; padding: 13px 15px; display: flex; flex-direction: column; gap: 8px;
      }
      .rt-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .rt-btn {
        padding: 6px 11px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.3);
        background: rgba(30,41,59,0.85); color: #e2e8f0; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      .rt-btn:hover { background: rgba(51,65,85,0.95); }
      .rt-btn.primary { background: #2563eb; border-color: #3b82f6; color: #fff; }
      .rt-btn.danger { border-color: rgba(239,68,68,0.5); color: #fca5a5; }
      .rt-in, .rt-sel, .rt-ta {
        width: 100%; background: rgba(15,23,42,0.95); border: 1px solid rgba(148,163,184,0.28);
        border-radius: 8px; padding: 7px 10px; color: #f8fafc; font-size: 12.5px; font-family: inherit;
      }
      .rt-badge {
        display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px;
        font-size: 11px; font-weight: 700; background: rgba(59,130,246,0.2); color: #93c5fd;
        border: 1px solid rgba(96,165,250,0.35); margin-left: 8px;
      }
      .rt-out {
        font-size: 12px; color: #cbd5e1; background: rgba(2,6,23,0.55);
        border: 1px solid rgba(148,163,184,0.18); border-radius: 8px; padding: 8px 10px;
        white-space: pre-wrap; line-height: 1.45;
      }
    `;
    document.head.appendChild(st);
  }

  function renderPane(pane) {
    pane.textContent = "";
    const top = document.createElement("div");
    top.className = "rt-row";
    const hdr = document.createElement("div");
    const h = document.createElement("div");
    h.style.cssText = "font-size:17px;font-weight:700;";
    h.textContent = "Scheduled Daily Routines & Briefings";
    const sub = document.createElement("div");
    sub.style.cssText = "font-size:12px;color:#94a3b8;margin-top:2px;";
    sub.textContent = "Automate spoken morning briefings, evening recaps, and custom schedules.";
    hdr.append(h, sub);
    const refreshBtn = document.createElement("button");
    refreshBtn.className = "rt-btn";
    refreshBtn.textContent = "↻ Refresh";
    top.append(hdr, refreshBtn);

    const statusBar = document.createElement("div");
    statusBar.style.cssText = "font-size:12px;color:#93c5fd;min-height:16px;";

    // Add routine form
    const form = document.createElement("div");
    form.className = "rt-card";
    const fTitle = document.createElement("div");
    fTitle.style.cssText = "font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;";
    fTitle.textContent = "Add New Routine";
    const nameIn = document.createElement("input");
    nameIn.className = "rt-in";
    nameIn.placeholder = "Routine name (e.g. Afternoon Stretch Check)";
    const schedRow = document.createElement("div");
    schedRow.style.cssText = "display:grid;grid-template-columns:1fr 120px 1fr;gap:8px;";
    const typeSel = document.createElement("select");
    typeSel.className = "rt-sel";
    for (const [v, lbl] of [["daily", "Daily"], ["weekdays", "Weekdays (Mon–Fri)"], ["weekends", "Weekends (Sat–Sun)"], ["cron", "Custom Cron"]]) {
      const o = document.createElement("option");
      o.value = v; o.textContent = lbl;
      typeSel.appendChild(o);
    }
    const timeIn = document.createElement("input");
    timeIn.className = "rt-in";
    timeIn.type = "time";
    timeIn.value = "09:00";
    const cronIn = document.createElement("input");
    cronIn.className = "rt-in";
    cronIn.placeholder = "Cron (e.g. 0 9 * * 1-5)";
    cronIn.style.display = "none";
    typeSel.addEventListener("change", () => {
      const isCron = typeSel.value === "cron";
      timeIn.style.display = isCron ? "none" : "";
      cronIn.style.display = isCron ? "" : "none";
    });
    schedRow.append(typeSel, timeIn, cronIn);

    const promptTa = document.createElement("textarea");
    promptTa.className = "rt-ta";
    promptTa.rows = 2;
    promptTa.placeholder = "What should Hana say or brief you on when this routine runs?";

    const addBtn = document.createElement("button");
    addBtn.className = "rt-btn primary";
    addBtn.style.alignSelf = "flex-start";
    addBtn.textContent = "＋ Create Routine";
    addBtn.addEventListener("click", async () => {
      if (!nameIn.value.trim() || !promptTa.value.trim()) {
        statusBar.textContent = "Please enter both a routine name and prompt.";
        return;
      }
      try {
        await apiReq("/api/routines", "POST", {
          name: nameIn.value.trim(),
          enabled: true,
          schedule_type: typeSel.value,
          time_hhmm: timeIn.value || "09:00",
          cron_expr: cronIn.value.trim(),
          prompt: promptTa.value.trim(),
          include_memories: true,
          speak_aloud: true,
        });
        nameIn.value = "";
        promptTa.value = "";
        statusBar.textContent = "Routine created ✓";
        loadList();
      } catch (err) {
        statusBar.textContent = "Create failed: " + err.message;
      }
    });
    form.append(fTitle, nameIn, schedRow, promptTa, addBtn);

    const listBox = document.createElement("div");
    listBox.style.cssText = "display:flex;flex-direction:column;gap:10px;";

    async function loadList() {
      try {
        const res = await apiReq("/api/routines");
        const items = Array.isArray(res?.routines) ? res.routines : [];
        listBox.textContent = "";
        for (const r of items) {
          const card = document.createElement("div");
          card.className = "rt-card";
          const header = document.createElement("div");
          header.className = "rt-row";
          const left = document.createElement("div");
          const nm = document.createElement("span");
          nm.style.cssText = "font-weight:700;font-size:14px;";
          nm.textContent = r.name;
          const badge = document.createElement("span");
          badge.className = "rt-badge";
          badge.textContent = r.schedule_type === "cron" ? `cron: ${r.cron_expr}` : `${r.schedule_type} · ${r.time_hhmm}`;
          left.append(nm, badge);

          const actions = document.createElement("div");
          actions.style.cssText = "display:flex;gap:6px;";
          const tog = document.createElement("button");
          tog.className = "rt-btn" + (r.enabled ? " primary" : "");
          tog.textContent = r.enabled ? "Enabled" : "Off";
          tog.addEventListener("click", async () => {
            try {
              await apiReq(`/api/routines/${encodeURIComponent(r.id)}`, "PUT", { enabled: !r.enabled });
              loadList();
            } catch (err) { statusBar.textContent = "Toggle failed: " + err.message; }
          });

          const runBtn = document.createElement("button");
          runBtn.className = "rt-btn";
          runBtn.textContent = "▶ Run Now";
          runBtn.addEventListener("click", async () => {
            runBtn.disabled = true;
            statusBar.textContent = `Running "${r.name}"…`;
            try {
              const out = await apiReq(`/api/routines/${encodeURIComponent(r.id)}/run-now`, "POST", {});
              statusBar.textContent = `Ran "${r.name}" ✓`;
              loadList();
              void out;
            } catch (err) {
              statusBar.textContent = "Run failed: " + err.message;
            } finally {
              runBtn.disabled = false;
            }
          });

          const delBtn = document.createElement("button");
          delBtn.className = "rt-btn danger";
          delBtn.textContent = "🗑";
          delBtn.addEventListener("click", async () => {
            if (!window.confirm(`Delete routine "${r.name}"?`)) return;
            try {
              await apiReq(`/api/routines/${encodeURIComponent(r.id)}`, "DELETE");
              loadList();
            } catch (err) { statusBar.textContent = "Delete failed: " + err.message; }
          });

          actions.append(tog, runBtn, delBtn);
          header.append(left, actions);

          const pr = document.createElement("div");
          pr.style.cssText = "font-size:12px;color:#94a3b8;";
          pr.textContent = r.prompt;
          card.append(header, pr);

          if (r.last_output) {
            const outEl = document.createElement("div");
            outEl.className = "rt-out";
            outEl.textContent = `Last run (${r.last_run_at || "recent"}): ${r.last_output}`;
            card.appendChild(outEl);
          }
          listBox.appendChild(card);
        }
      } catch (err) {
        statusBar.textContent = "Could not load routines: " + err.message;
      }
    }

    // Quiet Hours & Away Webhook Notification settings card
    const qCard = document.createElement("div");
    qCard.className = "rt-card";
    qCard.style.borderColor = "rgba(96,165,250,0.3)";
    const qTitle = document.createElement("div");
    qTitle.style.cssText = "font-size:12px;font-weight:700;color:#93c5fd;text-transform:uppercase;";
    qTitle.textContent = "🌙 Quiet Hours (Do-Not-Disturb) & Away Alerts";

    const qRow1 = document.createElement("div");
    qRow1.style.cssText = "display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;";
    const qChk = document.createElement("input");
    qChk.type = "checkbox";
    const qChkLbl = document.createElement("label");
    qChkLbl.style.cssText = "display:flex;align-items:center;gap:5px;cursor:pointer;";
    qChkLbl.append(qChk, "Enable Quiet Hours");
    const qStart = document.createElement("input");
    qStart.className = "rt-in"; qStart.type = "time"; qStart.value = "23:00"; qStart.style.width = "105px";
    const qEnd = document.createElement("input");
    qEnd.className = "rt-in"; qEnd.type = "time"; qEnd.value = "07:00"; qEnd.style.width = "105px";
    const qMode = document.createElement("select");
    qMode.className = "rt-sel";
    for (const [mv, ml] of [["mute_voice", "Mute Voice (Text/Webhook Only)"], ["skip", "Skip Completely"]]) {
      const o = document.createElement("option");
      o.value = mv; o.textContent = ml;
      qMode.appendChild(o);
    }
    qRow1.append(qChkLbl, qStart, document.createTextNode("to"), qEnd, qMode);

    const qRow2 = document.createElement("div");
    qRow2.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;";
    const wChk = document.createElement("input");
    wChk.type = "checkbox";
    const wChkLbl = document.createElement("label");
    wChkLbl.style.cssText = "display:flex;align-items:center;gap:5px;cursor:pointer;";
    wChkLbl.append(wChk, "Away Webhook (Discord/Slack/ntfy)");
    const wUrl = document.createElement("input");
    wUrl.className = "rt-in"; wUrl.style.flex = "1"; wUrl.style.minWidth = "180px";
    wUrl.placeholder = "https://discord.com/api/webhooks/... or https://ntfy.sh/...";
    const qSaveBtn = document.createElement("button");
    qSaveBtn.className = "rt-btn primary";
    qSaveBtn.textContent = "Save";
    const qTestBtn = document.createElement("button");
    qTestBtn.className = "rt-btn";
    qTestBtn.textContent = "Test";
    qRow2.append(wChkLbl, wUrl, qSaveBtn, qTestBtn);
    qCard.append(qTitle, qRow1, qRow2);

    async function loadProactiveSettings() {
      try {
        const res = await apiReq("/api/routines/settings");
        const s = (res && res.settings) || {};
        qChk.checked = !!s.quiet_hours_enabled;
        qStart.value = s.quiet_start || "23:00";
        qEnd.value = s.quiet_end || "07:00";
        qMode.value = s.quiet_mode || "mute_voice";
        wChk.checked = !!s.away_webhook_enabled;
        wUrl.value = s.away_webhook_url || "";
      } catch (_) {}
    }

    qSaveBtn.addEventListener("click", async () => {
      try {
        await apiReq("/api/routines/settings", "PUT", {
          quiet_hours_enabled: qChk.checked,
          quiet_start: qStart.value || "23:00",
          quiet_end: qEnd.value || "07:00",
          quiet_mode: qMode.value,
          away_webhook_enabled: wChk.checked,
          away_webhook_url: wUrl.value.trim(),
        });
        statusBar.textContent = "Quiet Hours & Away Alert settings saved ✓";
      } catch (err) {
        statusBar.textContent = "Save failed: " + err.message;
      }
    });

    qTestBtn.addEventListener("click", async () => {
      qTestBtn.disabled = true;
      statusBar.textContent = "Sending test away notification…";
      try {
        await apiReq("/api/routines/test-webhook", "POST", { away_webhook_url: wUrl.value.trim() });
        statusBar.textContent = "Test away notification delivered ✓";
      } catch (err) {
        statusBar.textContent = "Webhook test failed: " + err.message;
      } finally {
        qTestBtn.disabled = false;
      }
    });

    refreshBtn.addEventListener("click", () => { loadList(); loadProactiveSettings(); });
    pane.append(top, statusBar, qCard, form, listBox);
    loadProactiveSettings();
    loadList();
  }

  function showPane(rail, contentPane) {
    active = true;
    ensureStyles();
    for (const [cls, pid, bid, sel] of [
      ["oa-rm-active", "oa-rm-pane", "oa-rm-nav-btn", "oa-rm-selected"],
      ["oa-vc-active", "oa-vc-pane", "oa-vc-nav-btn", "oa-vc-selected"],
    ]) {
      rail.classList.remove(cls);
      contentPane.classList.remove(cls);
      const p = document.getElementById(pid);
      if (p) p.style.display = "none";
      const b = document.getElementById(bid);
      if (b) b.classList.remove(sel);
    }
    rail.classList.add("oa-rt-active");
    contentPane.classList.add("oa-rt-active");
    let pane = document.getElementById(PANE_ID);
    if (!pane) {
      pane = document.createElement("div");
      pane.id = PANE_ID;
      contentPane.appendChild(pane);
    }
    pane.style.display = "flex";
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.add("oa-rt-selected");
    renderPane(pane);
  }

  function hidePane(rail, contentPane) {
    if (!active) return;
    active = false;
    const pane = document.getElementById(PANE_ID);
    if (pane) pane.style.display = "none";
    if (rail) rail.classList.remove("oa-rt-active");
    if (contentPane) contentPane.classList.remove("oa-rt-active");
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.remove("oa-rt-selected");
  }

  function injectNav() {
    const rail = document.querySelector('[data-studio-nav="rail"]');
    const contentPane = document.querySelector('[data-studio-content="pane"]');
    if (!rail || !contentPane) {
      active = false;
      return;
    }
    ensureStyles();
    if (!rail.dataset.rtRailWired) {
      rail.dataset.rtRailWired = "1";
      rail.addEventListener("click", (e) => {
        const targetBtn = e.target && e.target.closest ? e.target.closest("button, [role='tab']") : null;
        if (targetBtn && targetBtn.id !== NAV_BTN_ID) hidePane(rail, contentPane);
      }, true);
    }
    if (document.getElementById(NAV_BTN_ID)) return;

    const btn = document.createElement("button");
    btn.id = NAV_BTN_ID;
    btn.type = "button";
    const t = document.createElement("div");
    t.style.cssText = "font-size:13px;font-weight:600;line-height:1.25;";
    t.textContent = "Routines";
    const s = document.createElement("div");
    s.style.cssText = "font-size:11px;color:rgba(148,163,184,0.65);margin-top:2px;line-height:1.2;";
    s.textContent = "Daily Briefings & Schedules";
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

