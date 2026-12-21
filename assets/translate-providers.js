/**
 * Translate Providers Settings UI — injected directly below "TTS Providers"
 * in Assistant Studio Settings. Supports LibreTranslate, DeepLX, and Tencent
 * with live hot-reload (no restart) and interactive translation testing.
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") {
      return;
    }
  } catch (_) {}

  const NAV_BTN_ID = "oa-tr-nav-btn";
  const PANE_ID = "oa-tr-pane";
  const STYLE_ID = "oa-tr-style";

  let active = false;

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

  async function apiReq(path, method = "GET", body = null) {
    const headers = { Accept: "application/json" };
    const key = getApiKey();
    if (key) headers.Authorization = "Bearer " + key;
    const opts = { method, headers };
    if (body !== null) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const resp = await fetch(getBaseUrl() + path, opts);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
    return data;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      [data-studio-nav="rail"].oa-tr-active > button:not(#${NAV_BTN_ID}) {
        background: rgba(255,255,255,0.025) !important;
        border-color: transparent !important;
        box-shadow: none !important;
        color: rgba(226,232,240,0.78) !important;
      }
      [data-studio-content="pane"].oa-tr-active > :not(#${PANE_ID}) {
        display: none !important;
      }
      #${NAV_BTN_ID} {
        position: relative; width: 100%; text-align: left;
        padding: 10px 14px 10px 16px; border-radius: 11px;
        border: 1px solid transparent; background: rgba(255,255,255,0.025);
        color: rgba(226,232,240,0.78); cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease;
      }
      #${NAV_BTN_ID}:hover { background: rgba(255,255,255,0.07); }
      #${NAV_BTN_ID}.oa-tr-selected {
        background: linear-gradient(135deg, rgba(37,99,235,0.28), rgba(59,130,246,0.16)) !important;
        border: 1px solid rgba(96,165,250,0.65) !important;
        box-shadow: 0 0 0 1px rgba(147,197,253,0.25) !important;
        color: #f8fafc !important;
      }
      #${PANE_ID} { display: none; flex-direction: column; gap: 14px; color: #e2e8f0; }
      .tr-card {
        border: 1px solid rgba(148,163,184,0.22); background: rgba(15,23,42,0.72);
        border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px;
      }
      .tr-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
      .tr-pills { display: flex; gap: 8px; flex-wrap: wrap; }
      .tr-pill {
        padding: 6px 13px; border-radius: 9px; border: 1px solid rgba(148,163,184,0.28);
        background: rgba(15,23,42,0.85); color: #cbd5e1; font-size: 12.5px; font-weight: 600; cursor: pointer;
      }
      .tr-pill.on { background: #2563eb; border-color: #60a5fa; color: #fff; }
      .tr-label { font-size: 11.5px; font-weight: 600; color: #94a3b8; margin-bottom: 4px; display: block; }
      .tr-in {
        width: 100%; box-sizing: border-box; background: rgba(2,6,23,0.65);
        border: 1px solid rgba(148,163,184,0.28); border-radius: 8px;
        padding: 8px 10px; color: #f8fafc; font-size: 13px; font-family: inherit;
      }
      .tr-in:focus { outline: none; border-color: #60a5fa; }
      .tr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
      .tr-btn {
        padding: 7px 14px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.3);
        background: rgba(30,41,59,0.9); color: #e2e8f0; font-size: 12.5px; font-weight: 600; cursor: pointer;
      }
      .tr-btn.primary { background: #2563eb; border-color: #60a5fa; color: #fff; }
      .tr-btn:disabled { opacity: 0.55; cursor: default; }
      .tr-badge {
        display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px;
        font-size: 11px; font-weight: 700;
      }
      .tr-badge.on { background: rgba(34,197,94,0.18); color: #86efac; border: 1px solid rgba(34,197,94,0.4); }
      .tr-badge.off { background: rgba(148,163,184,0.14); color: #94a3b8; border: 1px solid rgba(148,163,184,0.3); }
    `;
    document.head.appendChild(st);
  }

  function makeField(labelText, inputEl) {
    const wrap = document.createElement("div");
    const lbl = document.createElement("label");
    lbl.className = "tr-label";
    lbl.textContent = labelText;
    wrap.append(lbl, inputEl);
    return wrap;
  }

  function renderPane(pane) {
    pane.textContent = "";

    const header = document.createElement("div");
    header.className = "tr-row";
    const titleWrap = document.createElement("div");
    const h = document.createElement("div");
    h.style.cssText = "font-size:17px;font-weight:700;color:#f8fafc;";
    h.textContent = "🌐 Translate Providers";
    const sub = document.createElement("div");
    sub.style.cssText = "font-size:12px;color:#94a3b8;margin-top:2px;";
    sub.textContent = "Translate Hana's spoken TTS output (e.g. English subtitles → Japanese voice) and switch engines live.";
    titleWrap.append(h, sub);
    const engineBadge = document.createElement("span");
    engineBadge.className = "tr-badge off";
    engineBadge.textContent = "Loading…";
    header.append(titleWrap, engineBadge);

    const statusLine = document.createElement("div");
    statusLine.style.cssText = "font-size:12px;color:#93c5fd;min-height:16px;";

    // Enable toggle + Provider pills card
    const topCard = document.createElement("div");
    topCard.className = "tr-card";
    const enableLbl = document.createElement("label");
    enableLbl.style.cssText = "display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;cursor:pointer;";
    const enableChk = document.createElement("input");
    enableChk.type = "checkbox";
    enableLbl.append(enableChk, "Enable Audio / TTS Translation");

    const provHdr = document.createElement("div");
    provHdr.className = "tr-label";
    provHdr.textContent = "Active Translation Engine";
    const pillsRow = document.createElement("div");
    pillsRow.className = "tr-pills";

    const providers = [
      ["libretranslate", "LibreTranslate (Self-Hosted / Local)"],
      ["deeplx", "DeepLX"],
      ["tencent", "Tencent Cloud"],
    ];
    let selectedProvider = "libretranslate";
    const pillBtns = {};

    // Provider detail fields
    const formCard = document.createElement("div");
    formCard.className = "tr-card";

    // LibreTranslate inputs
    const ltEndpoint = document.createElement("input"); ltEndpoint.className = "tr-in"; ltEndpoint.placeholder = "http://127.0.0.1:5000";
    const ltLang = document.createElement("input"); ltLang.className = "tr-in"; ltLang.placeholder = "ja, en, id, zh, ko…";
    const ltKey = document.createElement("input"); ltKey.className = "tr-in"; ltKey.type = "password"; ltKey.placeholder = "Optional (leave blank to keep current)";

    // DeepLX inputs
    const dxEndpoint = document.createElement("input"); dxEndpoint.className = "tr-in"; dxEndpoint.placeholder = "http://localhost:1188/v2/translate";
    const dxLang = document.createElement("input"); dxLang.className = "tr-in"; dxLang.placeholder = "JA, EN, ID, ZH, KO…";

    // Tencent inputs
    const tcRegion = document.createElement("input"); tcRegion.className = "tr-in"; tcRegion.placeholder = "ap-guangzhou";
    const tcSrc = document.createElement("input"); tcSrc.className = "tr-in"; tcSrc.placeholder = "en, zh, auto…";
    const tcTgt = document.createElement("input"); tcTgt.className = "tr-in"; tcTgt.placeholder = "ja, en, zh…";
    const tcSid = document.createElement("input"); tcSid.className = "tr-in"; tcSid.type = "password"; tcSid.placeholder = "Secret ID (leave blank to keep current)";
    const tcSkey = document.createElement("input"); tcSkey.className = "tr-in"; tcSkey.type = "password"; tcSkey.placeholder = "Secret Key (leave blank to keep current)";

    function renderProviderFields() {
      formCard.textContent = "";
      for (const [key, btn] of Object.entries(pillBtns)) {
        btn.classList.toggle("on", key === selectedProvider);
      }
      if (selectedProvider === "libretranslate") {
        const g = document.createElement("div");
        g.className = "tr-grid";
        g.append(
          makeField("LibreTranslate API Endpoint", ltEndpoint),
          makeField("Target Language Code", ltLang),
          makeField("API Key (optional)", ltKey)
        );
        formCard.appendChild(g);
      } else if (selectedProvider === "deeplx") {
        const g = document.createElement("div");
        g.className = "tr-grid";
        g.append(
          makeField("DeepLX API Endpoint", dxEndpoint),
          makeField("Target Language Code (e.g. JA, EN)", dxLang)
        );
        formCard.appendChild(g);
      } else {
        const g = document.createElement("div");
        g.className = "tr-grid";
        g.append(
          makeField("Tencent Region", tcRegion),
          makeField("Source Language", tcSrc),
          makeField("Target Language", tcTgt),
          makeField("Secret ID", tcSid),
          makeField("Secret Key", tcSkey)
        );
        formCard.appendChild(g);
      }
    }

    for (const [id, label] of providers) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tr-pill";
      b.textContent = label;
      b.addEventListener("click", () => {
        selectedProvider = id;
        renderProviderFields();
      });
      pillBtns[id] = b;
      pillsRow.appendChild(b);
    }

    topCard.append(enableLbl, provHdr, pillsRow);

    function collectPayload() {
      const lt = {
        libretranslate_api_endpoint: ltEndpoint.value.trim() || "http://127.0.0.1:5000",
        libretranslate_target_lang: ltLang.value.trim() || "ja",
      };
      if (ltKey.value.trim()) lt.libretranslate_api_key = ltKey.value.trim();

      const dx = {
        deeplx_api_endpoint: dxEndpoint.value.trim() || "http://localhost:1188/v2/translate",
        deeplx_target_lang: dxLang.value.trim() || "JA",
      };

      const tc = {
        region: tcRegion.value.trim() || "ap-guangzhou",
        source_lang: tcSrc.value.trim() || "zh",
        target_lang: tcTgt.value.trim() || "ja",
      };
      if (tcSid.value.trim()) tc.secret_id = tcSid.value.trim();
      if (tcSkey.value.trim()) tc.secret_key = tcSkey.value.trim();

      return {
        translate_audio: enableChk.checked,
        translate_provider: selectedProvider,
        libretranslate: lt,
        deeplx: dx,
        tencent: tc,
      };
    }

    const actionsRow = document.createElement("div");
    actionsRow.className = "tr-row";
    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "tr-btn primary";
    saveBtn.textContent = "💾 Save & Apply Live";
    actionsRow.appendChild(saveBtn);

    // Live Test Translation card
    const testCard = document.createElement("div");
    testCard.className = "tr-card";
    const testTitle = document.createElement("div");
    testTitle.style.cssText = "font-size:13px;font-weight:700;color:#cbd5e1;";
    testTitle.textContent = "🧪 Test Translation";
    const testRow = document.createElement("div");
    testRow.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;";
    const sampleIn = document.createElement("input");
    sampleIn.className = "tr-in";
    sampleIn.style.flex = "1";
    sampleIn.value = "Hello! How are you doing today?";
    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "tr-btn";
    testBtn.textContent = "Run Test";
    testRow.append(sampleIn, testBtn);
    const testOut = document.createElement("div");
    testOut.style.cssText = "font-size:12.5px;color:#cbd5e1;min-height:18px;padding:6px 9px;border-radius:8px;background:rgba(2,6,23,0.45);display:none;";
    testCard.append(testTitle, testRow, testOut);

    saveBtn.addEventListener("click", async () => {
      saveBtn.disabled = true;
      statusLine.textContent = "Saving & hot-reloading translation provider…";
      try {
        const res = await apiReq("/api/translate/config", "PUT", collectPayload());
        applyLoadedConfig(res);
        ltKey.value = "";
        tcSid.value = "";
        tcSkey.value = "";
        statusLine.textContent = "Saved & applied live (no restart needed) ✓";
      } catch (err) {
        statusLine.textContent = "Save failed: " + err.message;
      } finally {
        saveBtn.disabled = false;
      }
    });

    testBtn.addEventListener("click", async () => {
      testBtn.disabled = true;
      testOut.style.display = "block";
      testOut.textContent = "Testing translation…";
      try {
        const payload = collectPayload();
        payload.text = sampleIn.value.trim() || "Hello! How are you doing today?";
        const res = await apiReq("/api/translate/test", "POST", payload);
        testOut.textContent = `✓ [${res.provider} · ${res.latency_ms} ms] → ${res.translated}`;
      } catch (err) {
        testOut.textContent = "✗ " + err.message;
      } finally {
        testBtn.disabled = false;
      }
    });

    function applyLoadedConfig(res) {
      const cfg = (res && res.config) || {};
      enableChk.checked = !!cfg.translate_audio;
      selectedProvider = cfg.translate_provider || "libretranslate";
      const lt = cfg.libretranslate || {};
      ltEndpoint.value = lt.libretranslate_api_endpoint || "http://127.0.0.1:5000";
      ltLang.value = lt.libretranslate_target_lang || "ja";
      ltKey.placeholder = lt.has_api_key ? "•••••••• (saved — leave blank to keep)" : "Optional (leave blank if self-hosted)";

      const dx = cfg.deeplx || {};
      dxEndpoint.value = dx.deeplx_api_endpoint || "http://localhost:1188/v2/translate";
      dxLang.value = dx.deeplx_target_lang || "JA";

      const tc = cfg.tencent || {};
      tcRegion.value = tc.region || "ap-guangzhou";
      tcSrc.value = tc.source_lang || "zh";
      tcTgt.value = tc.target_lang || "ja";
      tcSid.placeholder = tc.has_secret_id ? "•••••••• (saved — leave blank to keep)" : "Tencent Secret ID";
      tcSkey.placeholder = tc.has_secret_key ? "•••••••• (saved — leave blank to keep)" : "Tencent Secret Key";

      const activeEngine = !!(res && res.active_engine_loaded);
      engineBadge.className = "tr-badge " + (activeEngine ? "on" : "off");
      engineBadge.textContent = activeEngine ? `Active: ${selectedProvider}` : "Disabled";
      renderProviderFields();
    }

    pane.append(header, statusLine, topCard, formCard, actionsRow, testCard);
    renderProviderFields();

    apiReq("/api/translate/config")
      .then((res) => {
        applyLoadedConfig(res);
        statusLine.textContent = "";
      })
      .catch((err) => {
        statusLine.textContent = "Could not load translate config: " + err.message;
      });
  }

  function showPane(rail, contentPane) {
    active = true;
    ensureStyles();
    for (const [cls, pid, bid, sel] of [
      ["oa-rm-active", "oa-rm-pane", "oa-rm-nav-btn", "oa-rm-selected"],
      ["oa-vc-active", "oa-vc-pane", "oa-vc-nav-btn", "oa-vc-selected"],
      ["oa-rt-active", "oa-rt-pane", "oa-rt-nav-btn", "oa-rt-selected"],
    ]) {
      rail.classList.remove(cls);
      contentPane.classList.remove(cls);
      const p = document.getElementById(pid);
      if (p) p.style.display = "none";
      const b = document.getElementById(bid);
      if (b) b.classList.remove(sel);
    }
    rail.classList.add("oa-tr-active");
    contentPane.classList.add("oa-tr-active");
    let pane = document.getElementById(PANE_ID);
    if (!pane) {
      pane = document.createElement("div");
      pane.id = PANE_ID;
      contentPane.appendChild(pane);
    }
    pane.style.display = "flex";
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.add("oa-tr-selected");
    renderPane(pane);
  }

  function hidePane(rail, contentPane) {
    if (!active) return;
    active = false;
    const pane = document.getElementById(PANE_ID);
    if (pane) pane.style.display = "none";
    if (rail) rail.classList.remove("oa-tr-active");
    if (contentPane) contentPane.classList.remove("oa-tr-active");
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.remove("oa-tr-selected");
  }

  function injectNav() {
    const rail = document.querySelector('[data-studio-nav="rail"]');
    const contentPane = document.querySelector('[data-studio-content="pane"]');
    if (!rail || !contentPane) { active = false; return; }
    ensureStyles();

    if (!rail.dataset.trRailWired) {
      rail.dataset.trRailWired = "1";
      rail.addEventListener(
        "click",
        (e) => {
          const targetBtn = e.target && e.target.closest ? e.target.closest("button, [role='tab']") : null;
          if (targetBtn && targetBtn.id !== NAV_BTN_ID) hidePane(rail, contentPane);
        },
        true
      );
    }

    if (document.getElementById(NAV_BTN_ID)) return;

    const btn = document.createElement("button");
    btn.id = NAV_BTN_ID;
    btn.type = "button";
    const t = document.createElement("div");
    t.style.cssText = "font-size:13px;font-weight:600;line-height:1.25;";
    t.textContent = "Translate Providers";
    const s = document.createElement("div");
    s.style.cssText = "font-size:11px;color:rgba(148,163,184,0.65);margin-top:2px;line-height:1.2;";
    s.textContent = "DeepLX / LibreTranslate / Tencent";
    btn.append(t, s);
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      showPane(rail, contentPane);
    });

    // Place directly below "TTS Providers"
    let ttsBtn = null;
    for (const child of Array.from(rail.children)) {
      if ((child.textContent || "").indexOf("TTS Providers") !== -1) {
        ttsBtn = child;
        break;
      }
    }
    if (ttsBtn) {
      ttsBtn.insertAdjacentElement("afterend", btn);
    } else {
      rail.appendChild(btn);
    }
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
