/**
 * Homelab Server Health & GPU Diagnostics Dashboard
 * Mounts cleanly inside Settings -> About (Version & Diagnostics).
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") {
      return;
    }
  } catch (_) {}

  const ROOT_ID = "oa-health-diag-root";
  const STYLE_ID = "oa-health-diag-style";
  let autoTimer = null;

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
    const headers = { Accept: "application/json" };
    const key = getApiKey();
    if (key) headers.Authorization = "Bearer " + key;
    const resp = await fetch(getBaseUrl() + path, { method: "GET", headers, cache: "no-store" });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err = new Error(data.detail || `HTTP ${resp.status}`);
      err.status = resp.status;
      throw err;
    }
    return data;
  }

  function fmtUptime(sec) {
    const s = Math.max(0, Number(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = Math.floor(s % 60);
    if (h > 0) return `${h}h ${m}m ${r}s`;
    if (m > 0) return `${m}m ${r}s`;
    return `${r}s`;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      #${ROOT_ID} {
        margin-top: 16px;
        display: flex; flex-direction: column; gap: 12px;
        color: #e2e8f0;
      }
      .hd-card {
        border: 1px solid rgba(148,163,184,0.22);
        background: rgba(15,23,42,0.75);
        border-radius: 12px; padding: 13px 15px;
        display: flex; flex-direction: column; gap: 10px;
      }
      .hd-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .hd-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
      .hd-sub {
        border: 1px solid rgba(148,163,184,0.2);
        background: rgba(2,6,23,0.45);
        border-radius: 10px; padding: 10px 12px;
        display: flex; flex-direction: column; gap: 5px;
      }
      .hd-sub.ok { border-color: rgba(34,197,94,0.35); }
      .hd-sub.degraded { border-color: rgba(245,158,11,0.45); }
      .hd-sub.error { border-color: rgba(239,68,68,0.5); }
      .hd-pill {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;
      }
      .hd-pill.healthy, .hd-pill.ok { background: rgba(34,197,94,0.18); color: #86efac; border: 1px solid rgba(34,197,94,0.4); }
      .hd-pill.degraded { background: rgba(245,158,11,0.18); color: #fcd34d; border: 1px solid rgba(245,158,11,0.45); }
      .hd-pill.unhealthy, .hd-pill.error { background: rgba(239,68,68,0.18); color: #fca5a5; border: 1px solid rgba(239,68,68,0.45); }
      .hd-pill.disabled { background: rgba(148,163,184,0.14); color: #94a3b8; border: 1px solid rgba(148,163,184,0.3); }
      .hd-btn {
        padding: 5px 11px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.3);
        background: rgba(30,41,59,0.9); color: #e2e8f0; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      .hd-btn.primary { background: #2563eb; border-color: #60a5fa; color: #fff; }
      .hd-btn:disabled { opacity: 0.5; cursor: default; }
      .hd-bar-wrap { width: 100%; height: 7px; border-radius: 999px; background: rgba(30,41,59,0.9); overflow: hidden; }
      .hd-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #3b82f6, #60a5fa); transition: width 0.25s ease; }
      .hd-bar-fill.warn { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
      .hd-bar-fill.crit { background: linear-gradient(90deg, #ef4444, #f87171); }
      .hd-log-item {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px; padding: 6px 8px; border-radius: 7px;
        background: rgba(2,6,23,0.55); border: 1px solid rgba(148,163,184,0.16);
        display: flex; flex-direction: column; gap: 2px;
      }
    `;
    document.head.appendChild(st);
  }

  function makeBar(pct) {
    const p = Math.max(0, Math.min(100, Number(pct || 0)));
    const wrap = document.createElement("div");
    wrap.className = "hd-bar-wrap";
    const fill = document.createElement("div");
    fill.className = "hd-bar-fill" + (p >= 88 ? " crit" : p >= 72 ? " warn" : "");
    fill.style.width = p + "%";
    wrap.appendChild(fill);
    return wrap;
  }

  function buildDashboard() {
    ensureStyles();
    const root = document.createElement("div");
    root.id = ROOT_ID;

    let lastReport = null;

    // Header Card
    const hdrCard = document.createElement("div");
    hdrCard.className = "hd-card";
    hdrCard.style.borderColor = "rgba(96,165,250,0.32)";

    const topRow = document.createElement("div");
    topRow.className = "hd-row";
    const titleBox = document.createElement("div");
    const t = document.createElement("div");
    t.style.cssText = "font-size:15px;font-weight:700;color:#f8fafc;";
    t.textContent = "🩺 Server Health & GPU Diagnostics";
    const meta = document.createElement("div");
    meta.style.cssText = "font-size:11.5px;color:#94a3b8;margin-top:2px;";
    meta.textContent = "Running subsystem checks…";
    titleBox.append(t, meta);

    const statusPill = document.createElement("span");
    statusPill.className = "hd-pill disabled";
    statusPill.textContent = "Checking…";

    const ctrlRow = document.createElement("div");
    ctrlRow.className = "hd-row";
    const leftCtrl = document.createElement("div");
    leftCtrl.style.cssText = "display:flex;align-items:center;gap:10px;flex-wrap:wrap;";
    const autoLbl = document.createElement("label");
    autoLbl.style.cssText = "display:flex;align-items:center;gap:6px;font-size:12px;color:#cbd5e1;cursor:pointer;";
    const autoChk = document.createElement("input");
    autoChk.type = "checkbox";
    autoChk.checked = true;
    const liveBadge = document.createElement("span");
    liveBadge.textContent = "Live (2s)";
    autoLbl.append(autoChk, liveBadge);
    leftCtrl.append(statusPill, autoLbl);

    const rightCtrl = document.createElement("div");
    rightCtrl.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button"; copyBtn.className = "hd-btn"; copyBtn.textContent = "📋 Copy Report";
    const runBtn = document.createElement("button");
    runBtn.type = "button"; runBtn.className = "hd-btn primary"; runBtn.textContent = "↻ Run Check";
    rightCtrl.append(copyBtn, runBtn);
    ctrlRow.append(leftCtrl, rightCtrl);

    topRow.append(titleBox);
    hdrCard.append(topRow, ctrlRow);

    // Hardware & GPU Card
    const hwCard = document.createElement("div");
    hwCard.className = "hd-card";
    const hwTitle = document.createElement("div");
    hwTitle.style.cssText = "font-size:12px;font-weight:700;color:#93c5fd;text-transform:uppercase;";
    hwTitle.textContent = "Hardware & GPU Telemetry";
    const hwGrid = document.createElement("div");
    hwGrid.className = "hd-grid";
    hwCard.append(hwTitle, hwGrid);

    // Subsystems Card
    const subCard = document.createElement("div");
    subCard.className = "hd-card";
    const subTitle = document.createElement("div");
    subTitle.style.cssText = "font-size:12px;font-weight:700;color:#93c5fd;text-transform:uppercase;";
    subTitle.textContent = "Subsystems & Latencies";
    const subGrid = document.createElement("div");
    subGrid.className = "hd-grid";
    subCard.append(subTitle, subGrid);

    // Recent Errors Card
    const logCard = document.createElement("div");
    logCard.className = "hd-card";
    const logHdr = document.createElement("div");
    logHdr.className = "hd-row";
    const logTitle = document.createElement("div");
    logTitle.style.cssText = "font-size:12px;font-weight:700;color:#93c5fd;text-transform:uppercase;";
    logTitle.textContent = "Recent Warnings & Errors (Secret-Redacted)";
    logHdr.append(logTitle);
    const logList = document.createElement("div");
    logList.style.cssText = "display:flex;flex-direction:column;gap:6px;max-height:220px;overflow-y:auto;";
    logCard.append(logHdr, logList);

    root.append(hdrCard, hwCard, subCard, logCard);

    function renderHardware(sys, checkedAt) {
      meta.textContent = `Uptime ${fmtUptime(sys.uptime_seconds)} · Python ${sys.python_version || "?"} · ${sys.os || ""} · Updated ${checkedAt || ""}`;
      hwGrid.textContent = "";
      const hwItems = [
        {
          label: "Server Process RSS",
          val: `${sys.process_rss_mb || 0} MB (CPU ${sys.cpu_percent || 0}%)`,
          pct: Math.min(100, Number(sys.cpu_percent || 0)),
        },
        {
          label: "System RAM",
          val: `${sys.ram_used_gb || 0} / ${sys.ram_total_gb || 0} GB (${sys.ram_percent || 0}%)`,
          pct: Number(sys.ram_percent || 0),
        },
        {
          label: "Disk Space",
          val: `${sys.disk_free_gb || 0} GB free of ${sys.disk_total_gb || 0} GB (${sys.disk_used_percent || 0}% used)`,
          pct: Number(sys.disk_used_percent || 0),
        },
      ];
      const gpus = Array.isArray(sys.gpus) ? sys.gpus : [];
      if (gpus.length) {
        for (const g of gpus) {
          const tempStr = g.temperature_c !== null && g.temperature_c !== undefined ? ` · ${g.temperature_c}°C` : "";
          hwItems.push({
            label: `GPU ${g.index}: ${g.name}`,
            val: `${g.vram_used_mb} / ${g.vram_total_mb} MB (${g.vram_percent}%) · Util ${g.utilization_percent}%${tempStr}`,
            pct: Number(g.vram_percent || 0),
          });
        }
      } else {
        hwItems.push({
          label: "GPU VRAM",
          val: "CPU / External (no local NVIDIA GPU detected)",
          pct: 0,
        });
      }

      for (const item of hwItems) {
        const box = document.createElement("div");
        box.className = "hd-sub";
        const l = document.createElement("div");
        l.style.cssText = "font-size:11px;font-weight:700;color:#94a3b8;";
        l.textContent = item.label;
        const v = document.createElement("div");
        v.style.cssText = "font-size:12.5px;font-weight:600;color:#f8fafc;";
        v.textContent = item.val;
        box.append(l, v, makeBar(item.pct));
        hwGrid.appendChild(box);
      }
    }

    function renderEvents(evs) {
      logList.textContent = "";
      const list = Array.isArray(evs) ? evs : [];
      if (!list.length) {
        const empty = document.createElement("div");
        empty.style.cssText = "font-size:12px;color:#86efac;";
        empty.textContent = "✓ No recent warnings or errors recorded.";
        logList.appendChild(empty);
        return;
      }
      for (const ev of list) {
        const item = document.createElement("div");
        item.className = "hd-log-item";
        const head = document.createElement("div");
        head.style.cssText = "display:flex;justify-content:space-between;gap:8px;";
        const lv = document.createElement("span");
        lv.style.color = ev.level === "ERROR" || ev.level === "CRITICAL" ? "#fca5a5" : "#fcd34d";
        lv.style.fontWeight = "700";
        lv.textContent = `[${ev.level}] ${ev.source}`;
        const ts = document.createElement("span");
        ts.style.color = "#64748b";
        ts.textContent = (ev.timestamp || "").replace("T", " ").slice(0, 19);
        head.append(lv, ts);
        const msg = document.createElement("div");
        msg.style.color = "#e2e8f0";
        msg.textContent = ev.message || "";
        item.append(head, msg);
        logList.appendChild(item);
      }
    }

    function renderReport(r) {
      lastReport = r;
      const st = String(r.status || "unknown").toLowerCase();
      statusPill.className = "hd-pill " + st;
      statusPill.textContent =
        st === "healthy" ? "🟢 Healthy" : st === "degraded" ? "🟡 Degraded" : "🔴 Unhealthy";

      renderHardware(r.system || {}, r.checked_at || "");

      // Subsystems grid
      subGrid.textContent = "";
      for (const s of r.subsystems || []) {
        const sst = String(s.status || "disabled").toLowerCase();
        const card = document.createElement("div");
        card.className = "hd-sub " + sst;
        const top = document.createElement("div");
        top.className = "hd-row";
        const nm = document.createElement("span");
        nm.style.cssText = "font-size:12.5px;font-weight:700;color:#f8fafc;";
        nm.textContent = s.name || "Service";
        const pill = document.createElement("span");
        pill.className = "hd-pill " + sst;
        const lat = s.latency_ms !== null && s.latency_ms !== undefined ? ` · ${s.latency_ms}ms` : "";
        pill.textContent = sst.toUpperCase() + lat;
        top.append(nm, pill);

        const det = document.createElement("div");
        det.style.cssText = "font-size:11.5px;color:#cbd5e1;";
        det.textContent = s.detail || "";
        card.append(top, det);

        if (s.hint) {
          const hint = document.createElement("div");
          hint.style.cssText = "font-size:11px;color:#fcd34d;margin-top:2px;";
          hint.textContent = "💡 " + s.hint;
          card.appendChild(hint);
        }
        subGrid.appendChild(card);
      }

      renderEvents(r.recent_events);
    }

    let inFlight = false;
    let tickCount = 0;

    async function refresh(fresh) {
      if (inFlight) return;
      inFlight = true;
      runBtn.disabled = true;
      try {
        const report = await apiGet("/api/health/detailed" + (fresh ? "?fresh=1" : ""));
        renderReport(report);
      } catch (err) {
        statusPill.className = "hd-pill error";
        statusPill.textContent = "Error";
        meta.textContent = "Health check failed: " + err.message;
      } finally {
        runBtn.disabled = false;
        inFlight = false;
      }
    }

    let telemetryFallback = false;

    async function refreshFastTelemetry() {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const endpoint = telemetryFallback ? "/api/health/detailed?fresh=1" : "/api/health/telemetry";
        const tel = await apiGet(endpoint);
        if (tel && tel.system) {
          renderHardware(tel.system, tel.checked_at || "");
          if (lastReport) {
            lastReport.system = tel.system;
            lastReport.checked_at = tel.checked_at;
          }
        }
        if (tel && tel.recent_events) {
          renderEvents(tel.recent_events);
        }
      } catch (err) {
        if (err && err.status === 404 && !telemetryFallback) {
          telemetryFallback = true;
        }
      } finally {
        inFlight = false;
      }
    }

    function startLiveLoop() {
      if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
      if (!autoChk.checked) return;
      tickCount = 0;
      autoTimer = setInterval(() => {
        if (!document.getElementById(ROOT_ID)) {
          clearInterval(autoTimer);
          autoTimer = null;
          return;
        }
        if (document.visibilityState !== "visible") return;
        tickCount += 1;
        // Fast hardware/GPU telemetry every 2s; full subsystem probes every 20s (every 10th tick)
        if (tickCount % 10 === 0) {
          refresh(true);
        } else {
          refreshFastTelemetry();
        }
      }, 2000);
    }

    runBtn.addEventListener("click", () => refresh(true));
    copyBtn.addEventListener("click", async () => {
      if (!lastReport) return;
      const text = lastReport.compact_summary || JSON.stringify(lastReport, null, 2);
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "✓ Copied!";
        setTimeout(() => { copyBtn.textContent = "📋 Copy Report"; }, 1800);
      } catch (_) {
        copyBtn.textContent = "Copy failed";
      }
    });

    autoChk.addEventListener("change", () => {
      liveBadge.textContent = autoChk.checked ? "Live (2s)" : "Paused";
      startLiveLoop();
    });

    // Compact About & Version footer (replaces standalone About tab)
    const aboutFoot = document.createElement("div");
    aboutFoot.className = "hd-card";
    aboutFoot.style.cssText = "padding:10px 14px;flex-direction:row;align-items:center;justify-content:space-between;flex-wrap:wrap;";
    const verTxt = document.createElement("div");
    verTxt.style.cssText = "font-size:12px;color:#94a3b8;";
    verTxt.textContent = "Open Assistant Studio v1.2.1 · © 2026 Open Assistant Team";
    const ghLink = document.createElement("a");
    ghLink.href = "https://github.com/Kiramayatu/Open-anime-assistant";
    ghLink.target = "_blank";
    ghLink.rel = "noopener noreferrer";
    ghLink.style.cssText = "font-size:12px;color:#93c5fd;text-decoration:none;font-weight:600;";
    ghLink.textContent = "GitHub ↗";
    aboutFoot.append(verTxt, ghLink);
    root.appendChild(aboutFoot);

    refresh(false);
    startLiveLoop();
    return root;
  }

  window.__oaUnmountHealthDiagnostics = function () {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
    const existing = document.getElementById(ROOT_ID);
    if (existing) existing.remove();
  };

  window.__oaMountHealthDiagnostics = function (container) {
    if (!container) return;
    window.__oaUnmountHealthDiagnostics();
    const dash = buildDashboard();
    dash.style.marginTop = "0";
    container.appendChild(dash);
  };
})();
