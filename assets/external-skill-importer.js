/* Open Assistant Web Studio — External SKILL.md Importer & Malicious-Skill Guardrail UI
 * Injects an "📥 Import SKILL.md" button into Settings -> Brain & Memory,
 * allowing 2-step Preview + Security Scan before installing any external Agent Skill.
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") {
      return;
    }
  } catch (_) {}

  const BTN_ID = "oa-ext-skill-import-btn";
  const MODAL_ID = "oa-ext-skill-modal-backdrop";
  const STYLE_ID = "oa-ext-skill-style";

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

  async function apiPost(path, body) {
    const headers = { "Content-Type": "application/json" };
    const key = getApiKey();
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
    return { ok: resp.ok, status: resp.status, data };
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      #${BTN_ID} {
        padding: 4px 10px;
        border-radius: 7px;
        border: 1px solid rgba(96, 165, 250, 0.55);
        background: rgba(37, 99, 235, 0.24);
        color: #dbeafe;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.15s ease;
      }
      #${BTN_ID}:hover { background: rgba(37, 99, 235, 0.42); color: #fff; }
      #${MODAL_ID} {
        position: fixed;
        inset: 0;
        z-index: 100000;
        background: rgba(3, 7, 18, 0.76);
        backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: Inter, system-ui, -apple-system, sans-serif;
      }
      .oa-sk-dialog {
        width: min(640px, 100%);
        max-height: 88vh;
        overflow-y: auto;
        background: #0f1629;
        border: 1px solid rgba(148, 163, 184, 0.24);
        border-radius: 16px;
        padding: 20px;
        color: #f1f5f9;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
      }
      .oa-sk-input, .oa-sk-textarea {
        width: 100%;
        box-sizing: border-box;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 9px;
        color: #f8fafc;
        padding: 9px 11px;
        font-size: 13px;
        margin-top: 5px;
      }
      .oa-sk-textarea { min-height: 110px; font-family: ui-monospace, monospace; font-size: 12px; }
      .oa-sk-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 12px; }
      .oa-sk-btn {
        padding: 7px 14px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.28);
        background: rgba(255, 255, 255, 0.06);
        color: #e2e8f0;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .oa-sk-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.14); }
      .oa-sk-btn.primary {
        background: rgba(37, 99, 235, 0.42);
        border-color: rgba(96, 165, 250, 0.65);
        color: #fff;
      }
      .oa-sk-btn.primary:hover:not(:disabled) { background: rgba(37, 99, 235, 0.62); }
      .oa-sk-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .oa-sk-report {
        margin-top: 14px;
        padding: 12px 14px;
        border-radius: 11px;
        font-size: 12.5px;
        border: 1px solid rgba(148, 163, 184, 0.25);
        background: rgba(15, 23, 42, 0.7);
      }
      .oa-sk-report.safe { border-color: rgba(34, 197, 94, 0.55); background: rgba(20, 83, 45, 0.24); }
      .oa-sk-report.warning { border-color: rgba(245, 158, 11, 0.6); background: rgba(120, 53, 15, 0.26); }
      .oa-sk-report.blocked { border-color: rgba(239, 68, 68, 0.65); background: rgba(127, 29, 29, 0.3); }
    `;
    document.head.appendChild(st);
  }

  function openSkillModal() {
    ensureStyles();
    const existing = document.getElementById(MODAL_ID);
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = MODAL_ID;

    const dlg = document.createElement("div");
    dlg.className = "oa-sk-dialog";

    const header = document.createElement("div");
    header.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;";
    const title = document.createElement("div");
    title.style.cssText = "font-size:16px;font-weight:700;";
    title.textContent = "📥 Import External Agent Skill (SKILL.md)";
    const closeX = document.createElement("button");
    closeX.className = "oa-sk-btn";
    closeX.textContent = "✕";
    closeX.addEventListener("click", () => backdrop.remove());
    header.append(title, closeX);

    const sub = document.createElement("p");
    sub.style.cssText = "font-size:12px;color:#94a3b8;margin:6px 0 12px;";
    sub.textContent =
      "Import standard SKILL.md skills from GitHub/HTTPS or local .md files. Every skill is scanned by Hana's security guardrail before installation.";

    const urlLbl = document.createElement("label");
    urlLbl.style.cssText = "display:block;font-size:12px;color:#cbd5e1;font-weight:600;";
    urlLbl.textContent = "GitHub or Raw HTTPS URL (optional)";
    const urlInput = document.createElement("input");
    urlInput.type = "url";
    urlInput.className = "oa-sk-input";
    urlInput.placeholder = "https://github.com/owner/repo/blob/main/skills/my-skill/SKILL.md";
    urlLbl.appendChild(urlInput);

    const mdLbl = document.createElement("label");
    mdLbl.style.cssText = "display:block;font-size:12px;color:#cbd5e1;font-weight:600;margin-top:10px;";
    mdLbl.textContent = "Or Upload / Paste SKILL.md Content";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".md,.txt,text/markdown,text/plain";
    fileInput.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#94a3b8;";
    const mdArea = document.createElement("textarea");
    mdArea.className = "oa-sk-textarea";
    mdArea.placeholder = "---\nname: Example Skill\ndescription: When to use this skill\n---\n# Instructions\n...";
    mdLbl.append(fileInput, mdArea);

    let loadedFileName = "";
    fileInput.addEventListener("change", () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      loadedFileName = f.name;
      const reader = new FileReader();
      reader.onload = () => {
        mdArea.value = String(reader.result || "");
      };
      reader.readAsText(f);
    });

    const reportBox = document.createElement("div");
    reportBox.style.display = "none";

    const actionRow = document.createElement("div");
    actionRow.className = "oa-sk-row";
    const scanBtn = document.createElement("button");
    scanBtn.type = "button";
    scanBtn.className = "oa-sk-btn";
    scanBtn.textContent = "🔍 Scan & Preview";

    const installBtn = document.createElement("button");
    installBtn.type = "button";
    installBtn.className = "oa-sk-btn primary";
    installBtn.textContent = "✓ Install Skill";
    installBtn.disabled = true;

    const statusMsg = document.createElement("span");
    statusMsg.style.cssText = "font-size:12px;color:#93c5fd;";

    actionRow.append(scanBtn, installBtn, statusMsg);

    let lastPayload = null;
    let confirmWarningsChecked = false;

    function renderScanResult(skill, scan) {
      reportBox.style.display = "block";
      reportBox.className = "oa-sk-report " + (scan.verdict || "safe");
      reportBox.textContent = "";

      const badge = document.createElement("div");
      badge.style.cssText = "font-weight:700;margin-bottom:6px;";
      if (scan.verdict === "safe") {
        badge.textContent = `🟢 Security Scan Passed — "${skill?.title || "Skill"}" (${skill?.char_count || 0} chars)`;
      } else if (scan.verdict === "warning") {
        badge.textContent = `🟡 Security Warning — Review Required for "${skill?.title || "Skill"}"`;
      } else {
        badge.textContent = `🔴 Blocked by Security Guardrail — "${skill?.title || "Skill"}"`;
      }
      reportBox.appendChild(badge);

      const sum = document.createElement("div");
      sum.style.cssText = "color:#e2e8f0;margin-bottom:6px;";
      sum.textContent = scan.summary_message || "";
      reportBox.appendChild(sum);

      if (Array.isArray(scan.findings) && scan.findings.length > 0) {
        const ul = document.createElement("ul");
        ul.style.cssText = "margin:6px 0;padding-left:18px;color:#cbd5e1;";
        for (const f of scan.findings) {
          const li = document.createElement("li");
          li.textContent = `[${f.severity.toUpperCase()}] ${f.message}${f.snippet ? ` ("${f.snippet}")` : ""}`;
          ul.appendChild(li);
        }
        reportBox.appendChild(ul);
      }

      confirmWarningsChecked = false;
      if (scan.verdict === "safe") {
        installBtn.disabled = false;
      } else if (scan.verdict === "warning") {
        installBtn.disabled = true;
        const chkWrap = document.createElement("label");
        chkWrap.style.cssText = "display:flex;gap:7px;align-items:center;margin-top:8px;cursor:pointer;font-weight:600;color:#fde68a;";
        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.addEventListener("change", () => {
          confirmWarningsChecked = chk.checked;
          installBtn.disabled = !chk.checked;
        });
        const span = document.createElement("span");
        span.textContent = "I reviewed the warning(s) above and confirm installing this skill.";
        chkWrap.append(chk, span);
        reportBox.appendChild(chkWrap);
      } else {
        installBtn.disabled = true;
      }
    }

    scanBtn.addEventListener("click", async () => {
      const url = urlInput.value.trim();
      const markdown = mdArea.value.trim();
      if (!url && !markdown) {
        statusMsg.textContent = "Enter an HTTPS URL or paste/upload SKILL.md first.";
        return;
      }
      scanBtn.disabled = true;
      installBtn.disabled = true;
      statusMsg.textContent = "Scanning SKILL.md…";
      lastPayload = url ? { url } : { markdown, filename: loadedFileName };
      try {
        const res = await apiPost("/api/skills/external/preview", lastPayload);
        if (!res.ok) {
          const detail = res.data?.detail;
          statusMsg.textContent =
            (typeof detail === "string" ? detail : detail?.message) || `Error (${res.status})`;
          return;
        }
        statusMsg.textContent = "";
        renderScanResult(res.data.skill, res.data.scan);
      } catch (err) {
        statusMsg.textContent = "Scan failed: " + (err?.message || err);
      } finally {
        scanBtn.disabled = false;
      }
    });

    installBtn.addEventListener("click", async () => {
      if (!lastPayload) return;
      installBtn.disabled = true;
      statusMsg.textContent = "Installing skill…";
      try {
        const res = await apiPost("/api/skills/external/install", {
          ...lastPayload,
          confirm_warnings: confirmWarningsChecked,
          enabled: true,
        });
        if (!res.ok) {
          const detail = res.data?.detail;
          if (detail?.scan) renderScanResult(null, detail.scan);
          statusMsg.textContent =
            (typeof detail === "string" ? detail : detail?.message) || `Install blocked (${res.status})`;
          return;
        }
        statusMsg.textContent = `✓ Installed "${res.data?.skill?.title || "Skill"}"! Switch sub-tabs to view.`;
        setTimeout(() => backdrop.remove(), 1100);
      } catch (err) {
        statusMsg.textContent = "Install failed: " + (err?.message || err);
      }
    });

    dlg.append(header, sub, urlLbl, mdLbl, actionRow, reportBox);
    backdrop.appendChild(dlg);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.remove();
    });
    document.body.appendChild(backdrop);
  }

  function injectButtonIfBrainPane() {
    if (document.getElementById(BTN_ID)) return;
    const headings = document.querySelectorAll("p, div, h2, h3, span");
    for (const el of headings) {
      if (
        el.childNodes.length === 1 &&
        el.textContent &&
        el.textContent.trim() === "🧠 Brain — Memory, Skills & Hybrid RAG"
      ) {
        const headerRow = el.parentElement?.parentElement;
        if (!headerRow) continue;
        ensureStyles();
        const btn = document.createElement("button");
        btn.id = BTN_ID;
        btn.type = "button";
        btn.textContent = "📥 Import SKILL.md";
        btn.title = "Import an external SKILL.md from GitHub/HTTPS or local file with security scan";
        btn.addEventListener("click", openSkillModal);
        headerRow.appendChild(btn);
        break;
      }
    }
  }

  const obs = new MutationObserver(() => injectButtonIfBrainPane());
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    injectButtonIfBrainPane();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      obs.observe(document.body, { childList: true, subtree: true });
      injectButtonIfBrainPane();
    });
  }
})();

