/* Open Assistant Web Studio — Manga Translation Studio
 * Dedicated full-screen editor to verify / edit manga translations after Hana outputs a translated page in chat.
 * Entry points: chat card "Edit Translation", zoom-lightbox "Edit Translation", and Settings -> "Manga Studio".
 * Features: interactive bubble boxes (move / resize / draw / disable), per-bubble OCR + translation editing,
 * "Tell Hana" guided 1-bubble re-translation, AI Reviewer verification, font / style / erase controls,
 * glossary, split before/after compare, preview + non-destructive re-render & save.
 */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") return;
  } catch (_) {}

  const OVERLAY_ID = "oa-ms-overlay";
  const STYLE_ID = "oa-ms-style";
  const NAV_BTN_ID = "oa-ms-nav-btn";
  const LANGS = ["English", "Indonesian", "Spanish", "French", "German", "Portuguese", "Italian", "Russian", "Vietnamese", "Thai", "Japanese", "Korean", "Chinese"];

  const S = {
    open: false,
    projects: [],
    fonts: [],
    series: [],
    presets: [],
    exportOpen: false,
    project: null,
    selectedId: null,
    canvasMode: "translated",
    split: 50,
    showBoxes: true,
    drawMode: false,
    scope: "bubble",
    tab: "bubbles",
    flags: {},
    history: {},
    historyOpen: false,
    urls: { orig: "", trans: "", preview: "" },
    dirty: false,
    busy: "",
  };
  let els = {};
  let livePreviewTimer = null;
  let livePreviewSeq = 0;
  let livePreviewAbort = null;

  // ------------------------------------------------------------------ helpers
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
  async function api(path, method, body, signal) {
    const headers = {};
    const key = getApiKey();
    if (key) headers.Authorization = "Bearer " + key;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const resp = await fetch(getBaseUrl() + path, {
      method: method || "GET",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
    let data = null;
    try {
      data = await resp.json();
    } catch (_) {}
    if (!resp.ok) {
      const d = data && data.detail;
      throw new Error((typeof d === "string" ? d : d && d.message) || "HTTP " + resp.status);
    }
    return data;
  }
  async function fetchBlobUrl(path) {
    const headers = {};
    const key = getApiKey();
    if (key) headers.Authorization = "Bearer " + key;
    const resp = await fetch(getBaseUrl() + path, { headers });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    return URL.createObjectURL(await resp.blob());
  }
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "class") n.className = v;
        else if (k === "text") n.textContent = v;
        else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
        else if (k === "value") n.value = v;
        else if (k === "checked") n.checked = !!v;
        else n.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      n.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
    }
    return n;
  }
  function toast(msg, isErr) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.className = "oa-ms-toast show" + (isErr ? " err" : "");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (els.toast.className = "oa-ms-toast"), isErr ? 5200 : 2600);
  }
  function sel() {
    const p = S.project;
    return p ? p.bubbles.find((b) => b.id === S.selectedId) || null : null;
  }
  function dims() {
    const p = S.project;
    let W = (p && p.image_width) || 0;
    let H = (p && p.image_height) || 0;
    if ((!W || !H) && els.imgTrans && els.imgTrans.naturalWidth) {
      W = els.imgTrans.naturalWidth;
      H = els.imgTrans.naturalHeight;
    }
    return { W: W || 1, H: H || 1 };
  }
  function markDirty(v) {
    S.dirty = v !== false;
    if (els.dirty) els.dirty.textContent = S.dirty ? "● Unsaved changes — click Re-Render & Save to persist" : "All changes saved";
    if (els.dirty) els.dirty.className = "oa-ms-dirty" + (S.dirty ? " on" : "");
  }
  function setBusy(label) {
    S.busy = label || "";
    if (!els.root) return;
    els.root.classList.toggle("busy", !!label);
    if (els.busyLbl) els.busyLbl.textContent = label || "";
  }
  function revokeUrls() {
    for (const k of ["orig", "trans"]) {
      if (S.urls[k] && S.urls[k].startsWith("blob:")) URL.revokeObjectURL(S.urls[k]);
      S.urls[k] = "";
    }
    S.urls.preview = "";
  }
  function artifactIdFromUrl(u) {
    const m = /\/artifacts\/([A-Za-z0-9_-]+)\/download/.exec(String(u || ""));
    return m ? m[1] : "";
  }
  function payload() {
    const p = S.project;
    return {
      bubbles: p.bubbles,
      glossary: p.glossary,
      target_language: p.target_language,
      series_id: p.series_id || "",
      chapter_label: p.chapter_label || "",
      page_order: p.page_order || 0,
    };
  }
  function chapterPages() {
    if (!S.projects.length) return [];
    const cur = S.project;
    let list = S.projects.slice();
    if (cur && cur.chapter_label) {
      const same = list.filter((p) => p.chapter_label === cur.chapter_label);
      if (same.length > 0) list = same;
    }
    list.sort((a, b) => {
      const oa = a.page_order || 0, ob = b.page_order || 0;
      if (oa !== ob) return oa - ob;
      return String(a.source_filename || "").localeCompare(String(b.source_filename || ""));
    });
    return list;
  }

  // -------------------------------------------------------------------- styles
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      #${OVERLAY_ID}{position:fixed;inset:0;z-index:100000;background:#0b0f19;color:#e5e7eb;display:flex;flex-direction:column;font-family:Inter,system-ui,-apple-system,sans-serif;font-size:13px}
      #${OVERLAY_ID} *{box-sizing:border-box}
      #${OVERLAY_ID}.busy .oa-ms-main{cursor:progress}
      .oa-ms-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(148,163,184,.22);background:#111827}
      .oa-ms-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
      .oa-ms-title{font-weight:800;font-size:14px}
      .oa-ms-btn{padding:6px 11px;border-radius:8px;border:1px solid rgba(148,163,184,.32);background:rgba(255,255,255,.06);color:#e5e7eb;font-weight:600;font-size:12px;cursor:pointer}
      .oa-ms-btn:hover:not(:disabled){background:rgba(255,255,255,.14)}
      .oa-ms-btn:disabled{opacity:.45;cursor:not-allowed}
      .oa-ms-btn.primary{background:#2563eb;border-color:#60a5fa;color:#fff}
      .oa-ms-btn.warn{border-color:#f59e0b}
      .oa-ms-btn.danger{color:#fca5a5}
      .oa-ms-sel,.oa-ms-in,.oa-ms-ta{background:#0f172a;border:1px solid rgba(148,163,184,.3);color:#f1f5f9;border-radius:8px;padding:6px 9px;font-size:12px;width:100%}
      .oa-ms-sel.auto{width:auto}
      .oa-ms-ta{resize:vertical;min-height:52px;font-family:inherit}
      .oa-ms-main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(320px,1fr)}
      @media (max-width:900px){.oa-ms-main{grid-template-columns:1fr;overflow-y:auto}}
      .oa-ms-left{display:flex;flex-direction:column;gap:8px;padding:12px;min-height:0;border-right:1px solid rgba(148,163,184,.2);background:#0d1322}
      .oa-ms-stage{flex:1;min-height:0;overflow:auto;display:flex;justify-content:center;align-items:flex-start;padding:6px}
      .oa-ms-page{position:relative;max-width:100%;max-height:none;background:#fff;box-shadow:0 10px 36px rgba(0,0,0,.55);user-select:none;touch-action:none;margin:auto}
      .oa-ms-page img{display:block;width:100%;height:auto;pointer-events:none}
      .oa-ms-page img.trans{position:absolute;inset:0}
      .oa-ms-boxes{position:absolute;inset:0}
      .oa-ms-box{position:absolute;border:2px dashed rgba(59,130,246,.9);border-radius:8px;cursor:move;touch-action:none}
      .oa-ms-box:hover{box-shadow:0 0 0 2px rgba(59,130,246,.3)}
      .oa-ms-box.sel{border-style:solid;box-shadow:0 0 0 3px rgba(59,130,246,.45);z-index:5}
      .oa-ms-box.flag{border-color:#f59e0b}
      .oa-ms-box.low{border-color:#fb923c}
      .oa-ms-box.off{opacity:.35;border-style:dotted}
      .oa-ms-box.hide{border-color:transparent;box-shadow:none}
      .oa-ms-tag{position:absolute;top:-11px;left:-9px;min-width:22px;height:22px;padding:0 6px;border-radius:999px;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;background:#2563eb;color:#fff;box-shadow:0 2px 6px rgba(0,0,0,.4)}
      .oa-ms-box.flag .oa-ms-tag{background:#f59e0b;color:#111827}
      .oa-ms-handle{position:absolute;right:-6px;bottom:-6px;width:12px;height:12px;background:#2563eb;border:2px solid #fff;border-radius:3px;cursor:nwse-resize}
      .oa-ms-draw{position:absolute;border:2px solid #22c55e;background:rgba(34,197,94,.18);pointer-events:none}
      .oa-ms-splitline{position:absolute;top:0;bottom:0;width:2px;background:#2563eb;z-index:6;pointer-events:none}
      .oa-ms-seg{display:inline-flex;border:1px solid rgba(148,163,184,.3);border-radius:8px;overflow:hidden}
      .oa-ms-seg button{padding:5px 10px;font-size:12px;font-weight:600;background:transparent;color:#94a3b8;border:0;cursor:pointer}
      .oa-ms-seg button.on{background:#2563eb;color:#fff}
      .oa-ms-right{display:flex;flex-direction:column;min-height:0;min-width:0}
      .oa-ms-tabs{display:flex;border-bottom:1px solid rgba(148,163,184,.22);background:#111827}
      .oa-ms-tabs button{flex:1;padding:10px 8px;font-size:12px;font-weight:700;background:transparent;border:0;border-bottom:2px solid transparent;color:#94a3b8;cursor:pointer;white-space:nowrap}
      .oa-ms-tabs button.on{color:#f1f5f9;border-bottom-color:#2563eb}
      .oa-ms-pane{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:12px}
      .oa-ms-card{border:1px solid rgba(148,163,184,.25);background:#0f172a;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:9px}
      .oa-ms-lbl{font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.04em}
      .oa-ms-pills{display:flex;flex-wrap:wrap;gap:6px}
      .oa-ms-pill{padding:4px 10px;border-radius:8px;border:1px solid rgba(148,163,184,.3);background:#0f172a;color:#e5e7eb;font-size:12px;font-weight:700;cursor:pointer}
      .oa-ms-pill.on{background:#2563eb;border-color:#2563eb;color:#fff}
      .oa-ms-pill.flag{border-color:#f59e0b;color:#fbbf24}
      .oa-ms-pill.off{opacity:.5}
      .oa-ms-banner{border:1px solid #f59e0b;background:rgba(245,158,11,.1);border-radius:10px;padding:9px;display:flex;flex-direction:column;gap:6px}
      .oa-ms-banner.ok{border-color:#22c55e;background:rgba(34,197,94,.1)}
      .oa-ms-field{display:flex;flex-direction:column;gap:4px}
      .oa-ms-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      .oa-ms-chk{display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer}
      .oa-ms-muted{color:#94a3b8;font-size:12px}
      .oa-ms-dirty{font-size:12px;color:#94a3b8}
      .oa-ms-dirty.on{color:#fbbf24;font-weight:700}
      .oa-ms-toast{position:fixed;right:18px;bottom:18px;z-index:100002;max-width:360px;padding:10px 14px;border-radius:10px;background:#111827;border:1px solid #3b82f6;color:#f1f5f9;font-weight:600;font-size:12px;opacity:0;transform:translateY(8px);transition:all .18s;pointer-events:none}
      .oa-ms-toast.show{opacity:1;transform:none}
      .oa-ms-toast.err{border-color:#ef4444}
      .oa-ms-empty{margin:auto;max-width:420px;text-align:center;color:#94a3b8;line-height:1.5;padding:30px}
      .oa-ms-gloss{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:8px 10px;border-radius:9px;border:1px solid rgba(148,163,184,.25);background:#0f172a}
      .oa-ms-filmstrip{display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:10px;background:#0f172a;border:1px solid rgba(148,163,184,.22);overflow-x:auto;flex-shrink:0}
      .oa-ms-fitem{display:flex;align-items:center;gap:6px;padding:4px 9px;border-radius:8px;border:1px solid rgba(148,163,184,.28);background:#111827;color:#cbd5e1;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0}
      .oa-ms-fitem:hover{background:#1e293b}
      .oa-ms-fitem.on{background:#2563eb;border-color:#60a5fa;color:#fff}
      .oa-ms-expwrap{position:relative;display:inline-flex}
      .oa-ms-expmenu{position:absolute;right:0;top:calc(100% + 6px);min-width:210px;background:#111827;border:1px solid rgba(148,163,184,.35);border-radius:10px;padding:5px;display:flex;flex-direction:column;gap:3px;z-index:100005;box-shadow:0 12px 32px rgba(0,0,0,.55)}
      .oa-ms-expmenu button{width:100%;text-align:left;padding:7px 10px;border:0;border-radius:7px;background:transparent;color:#e5e7eb;font-size:12px;font-weight:600;cursor:pointer}
      .oa-ms-expmenu button:hover{background:#1f2937}
      .oa-ms-badge{display:inline-flex;align-items:center;padding:2px 6px;border-radius:6px;font-size:10px;font-weight:700;background:rgba(99,102,241,.2);color:#a5b4fc;border:1px solid rgba(129,140,248,.35)}
    `;
    document.head.appendChild(st);
  }

  // ------------------------------------------------------------------- loading
  async function loadFonts() {
    try {
      S.fonts = (await api("/api/manga/fonts")).fonts || [];
    } catch (_) {
      S.fonts = [];
    }
  }
  async function loadProjects() {
    try {
      S.projects = (await api("/api/manga/projects")).projects || [];
    } catch (_) {
      S.projects = [];
    }
  }
  async function loadSeries() {
    try {
      S.series = (await api("/api/manga/series")).series || [];
    } catch (_) {
      S.series = [];
    }
  }
  async function loadPresets() {
    try {
      S.presets = (await api("/api/manga/style-presets")).presets || [];
    } catch (_) {
      S.presets = [];
    }
  }
  async function loadProject(artifactId) {
    setBusy("Loading page…");
    try {
      const data = await api("/api/manga/projects/" + encodeURIComponent(artifactId));
      revokeUrls();
      S.project = data.project;
      S.flags = {};
      S.history = {};
      S.historyOpen = false;
      initHistory(S.project);
      S.selectedId = S.project.bubbles.length ? S.project.bubbles[0].id : null;
      S.canvasMode = "translated";
      const [orig, trans] = await Promise.all([
        fetchBlobUrl("/artifacts/" + encodeURIComponent(S.project.source_artifact_id) + "/download").catch(() => ""),
        fetchBlobUrl("/artifacts/" + encodeURIComponent(S.project.translated_artifact_id) + "/download").catch(() => ""),
      ]);
      S.urls.orig = orig;
      S.urls.trans = trans;
      markDirty(false);
      renderAll();
      // Auto-populate Romaji / Latin reading in the background for non-Latin bubbles
      const missingRom = S.project.bubbles.filter((b) => b.ocr_text && !b.romanization && hasNonLatin(b.ocr_text)).map((b) => b.id);
      if (missingRom.length) actRomanize(missingRom, true);
    } catch (err) {
      S.project = null;
      renderAll();
      toast("Could not open this page: " + err.message, true);
    } finally {
      setBusy("");
    }
  }

  // ------------------------------------------------------------------- actions
  function nextBubbleId() {
    let n = 1;
    const used = new Set(S.project.bubbles.map((b) => b.id));
    while (used.has("b" + n)) n++;
    return "b" + n;
  }
  function bubbleIndexLabel(b) {
    return "#" + (S.project.bubbles.indexOf(b) + 1);
  }
  function initHistory(project) {
    S.history = {};
    if (!project || !project.bubbles) return;
    for (const b of project.bubbles) {
      S.history[b.id] = { items: [{ text: b.translation || "", label: "Initial" }], idx: 0 };
    }
  }
  function ensureHistory(b) {
    if (!S.history[b.id]) {
      S.history[b.id] = { items: [{ text: b.translation || "", label: "Initial" }], idx: 0 };
    }
    return S.history[b.id];
  }
  function pushHistory(b, newText, label) {
    const h = ensureHistory(b);
    const cur = h.items[h.idx];
    // Preserve any manual edit the user typed before regenerating
    if (cur && (b.translation || "") !== cur.text) {
      h.items = h.items.slice(0, h.idx + 1);
      h.items.push({ text: b.translation || "", label: "Manual edit" });
      h.idx = h.items.length - 1;
    }
    if (h.items[h.idx] && h.items[h.idx].text === newText) return;
    h.items = h.items.slice(0, h.idx + 1);
    h.items.push({ text: newText, label: label || "Regenerated" });
    if (h.items.length > 20) {
      h.items = h.items.slice(h.items.length - 20);
    }
    h.idx = h.items.length - 1;
  }
  async function jumpHistory(b, nextIdx) {
    const h = ensureHistory(b);
    if (nextIdx < 0 || nextIdx >= h.items.length || nextIdx === h.idx) return;
    h.idx = nextIdx;
    b.translation = h.items[nextIdx].text;
    markDirty(true);
    renderAll();
    await actPreview(true);
    toast(`Restored v${nextIdx + 1}/${h.items.length} (${h.items[nextIdx].label}).`);
  }
  function scheduleLivePreview(delayMs) {
    if (!S.project) return;
    clearTimeout(livePreviewTimer);
    livePreviewTimer = setTimeout(() => {
      actPreview(true);
    }, typeof delayMs === "number" ? delayMs : 350);
  }
  async function actPreview(silent) {
    if (!S.project) return;
    clearTimeout(livePreviewTimer);
    if (livePreviewAbort) {
      try { livePreviewAbort.abort(); } catch (_) {}
    }
    const ctrl = new AbortController();
    livePreviewAbort = ctrl;
    const seq = ++livePreviewSeq;
    const pid = S.project.project_id;
    if (!silent) setBusy("Rendering preview…");
    try {
      const r = await api("/api/manga/projects/" + encodeURIComponent(pid) + "/render", "POST", { ...payload(), preview: true }, ctrl.signal);
      if (seq !== livePreviewSeq || !S.project || S.project.project_id !== pid) return;
      S.urls.preview = "data:" + r.mime_type + ";base64," + r.image_base64;
      S.canvasMode = "translated";
      renderCanvas();
      renderCanvasToolbar();
      if (!silent) toast("Preview updated (not saved yet).");
    } catch (err) {
      if (err && err.name === "AbortError") return;
      if (!silent) toast("Preview failed: " + err.message, true);
    } finally {
      if (!silent && seq === livePreviewSeq) setBusy("");
    }
  }
  async function actSave() {
    if (!S.project) return;
    setBusy("Re-rendering & saving…");
    try {
      const r = await api("/api/manga/projects/" + encodeURIComponent(S.project.project_id) + "/render", "POST", payload());
      S.project = r.project;
      const old = S.urls.trans;
      S.urls.trans = await fetchBlobUrl("/artifacts/" + encodeURIComponent(S.project.translated_artifact_id) + "/download");
      if (old && old.startsWith("blob:")) URL.revokeObjectURL(old);
      S.urls.preview = "";
      markDirty(false);
      renderAll();
      try {
        window.dispatchEvent(new CustomEvent("oa-manga-saved", { detail: { artifactId: S.project.translated_artifact_id } }));
      } catch (_) {}
      toast("Saved! Re-open the image in chat to see the updated version.");
    } catch (err) {
      toast("Save failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  async function actExport() {
    if (!S.project) return;
    setBusy("Exporting PNG…");
    try {
      const r = await api("/api/manga/projects/" + encodeURIComponent(S.project.project_id) + "/render", "POST", { ...payload(), export_png: true });
      const bin = atob(r.image_base64);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([buf], { type: "image/png" }));
      const a = el("a", { href: url, download: (S.project.translated_filename || "manga").replace(/\.[^.]+$/, "") + ".png" });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      toast("Export failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  async function actVerify() {
    if (!S.project) return;
    setBusy("AI Reviewer is checking every bubble…");
    try {
      const r = await api("/api/manga/projects/" + encodeURIComponent(S.project.project_id) + "/verify", "POST", payload());
      S.flags = r.flags || {};
      const firstIssue = S.project.bubbles.find((b) => S.flags[b.id] && S.flags[b.id].status === "issue");
      if (firstIssue) S.selectedId = firstIssue.id;
      S.tab = "bubbles";
      renderAll();
      toast(r.issue_count ? r.issue_count + " bubble(s) flagged by the " + (r.reviewer === "cloud_reviewer" ? "Cloud Reviewer" : "assistant LLM") + "." : "No issues found — translation looks good!");
    } catch (err) {
      toast("Verification failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  async function actRetranslate(ids, feedback) {
    if (!S.project) return;
    setBusy("Hana is re-translating…");
    try {
      const r = await api("/api/manga/projects/" + encodeURIComponent(S.project.project_id) + "/retranslate", "POST", { ...payload(), bubble_ids: ids, feedback: feedback || "" });
      let n = 0;
      const histLabel = feedback ? ("“" + feedback.slice(0, 32) + (feedback.length > 32 ? "…" : "") + "”") : "Regenerated";
      for (const b of S.project.bubbles) {
        if (r.translations && r.translations[b.id]) {
          pushHistory(b, r.translations[b.id], histLabel);
          b.translation = r.translations[b.id];
          delete S.flags[b.id];
          n++;
        }
      }
      markDirty(true);
      renderAll();
      if (n) {
        setBusy("Updating page preview…");
        await actPreview(true);
        toast("Updated " + n + " bubble(s) & refreshed preview. Use ◀ to revert or Save when happy.");
      }
    } catch (err) {
      toast("Re-translate failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  function hasNonLatin(txt) {
    return /[^\u0000-\u024F\s\d.,!?;:\-'"()[\]{}/\\@#$%^&*+=~`|<>…—–！？。、「」『』（）【】]/.test(String(txt || ""));
  }
  async function actRomanize(ids, quiet) {
    if (!S.project) return;
    const pid = S.project.project_id;
    if (!quiet) setBusy("Generating Romaji / Latin reading…");
    try {
      const body = quiet ? { bubble_ids: ids } : { ...payload(), bubble_ids: ids };
      const r = await api("/api/manga/projects/" + encodeURIComponent(pid) + "/romanize", "POST", body);
      if (!S.project || S.project.project_id !== pid) return;
      let n = 0;
      for (const b of S.project.bubbles) {
        if (r.romanizations && r.romanizations[b.id]) {
          b.romanization = r.romanizations[b.id];
          n++;
        }
      }
      if (n) {
        if (!quiet) markDirty(true);
        renderInspector();
        if (!quiet) toast("Updated Romaji / Latin reading for " + n + " bubble(s).");
      } else if (!quiet) {
        toast("Original text is already in Latin script or could not be romanized.");
      }
    } catch (err) {
      if (!quiet) toast("Romanize failed: " + err.message, true);
    } finally {
      if (!quiet) setBusy("");
    }
  }
  async function actReOcr(b) {
    setBusy("Reading text in box…");
    try {
      const r = await api("/api/manga/projects/" + encodeURIComponent(S.project.project_id) + "/ocr-box", "POST", { bbox: b.bbox, translate: false });
      if (r.ocr_text) {
        b.ocr_text = r.ocr_text;
        b.confidence = r.confidence || b.confidence;
        markDirty(true);
        renderInspector();
        toast("OCR updated. Click “Regenerate” to translate the new text.");
      } else toast("No text was found in that box.", true);
    } catch (err) {
      toast("OCR failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  async function addBubbleFromRect(x1, y1, x2, y2) {
    const { W, H } = dims();
    const bbox = [Math.max(0, Math.round(x1)), Math.max(0, Math.round(y1)), Math.min(W, Math.round(x2)), Math.min(H, Math.round(y2))];
    if (bbox[2] - bbox[0] < 12 || bbox[3] - bbox[1] < 12) return;
    if (S.project.bubbles.length >= 80) return toast("Maximum of 80 bubbles reached.", true);
    setBusy("Reading text in the new box…");
    let ocr = "", conf = 0.9, tr = "";
    try {
      const r = await api("/api/manga/projects/" + encodeURIComponent(S.project.project_id) + "/ocr-box", "POST", { bbox, translate: true, target_language: S.project.target_language });
      ocr = r.ocr_text || "";
      conf = r.confidence || 0.9;
      tr = r.translation || "";
    } catch (err) {
      toast("OCR failed — edit the text manually. (" + err.message + ")", true);
    } finally {
      setBusy("");
    }
    const b = { id: nextBubbleId(), bbox, ocr_text: ocr, romanization: "", translation: tr || ocr, confidence: Math.min(1, conf), enabled: true, verified: false, review_note: "", suggested_translation: "", style: { erase_mode: "auto", align: "center", line_spacing: 1.0, uppercase: false, font_size: 0, font_id: "", text_color: "", bg_color: "", stroke_width: null, stroke_color: "" } };
    S.project.bubbles.push(b);
    S.selectedId = b.id;
    S.drawMode = false;
    markDirty(true);
    renderAll();
    toast(ocr ? "Added bubble " + bubbleIndexLabel(b) + "." : "Added an empty bubble — type the original/translation manually.");
  }
  async function actUploadFont(file) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return toast("Font exceeds the 15 MB limit.", true);
    setBusy("Uploading font…");
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      const r = await api("/api/manga/fonts/upload", "POST", { filename: file.name, data_base64: btoa(bin) });
      S.fonts = r.fonts || S.fonts;
      applyStyle((st) => (st.font_id = r.font.id));
      toast("Font added: " + r.font.label);
    } catch (err) {
      toast("Font upload failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  function applyStyle(mut) {
    const p = S.project;
    if (!p) return;
    const targets = S.scope === "all" ? p.bubbles : [sel()].filter(Boolean);
    for (const b of targets) mut(b.style);
    markDirty(true);
    renderStylePane();
    scheduleLivePreview(160);
  }
  function confirmDiscard() {
    return !S.dirty || window.confirm("You have unsaved changes on this page. Discard them?");
  }
  function closeStudio() {
    if (!confirmDiscard()) return;
    S.open = false;
    revokeUrls();
    const o = document.getElementById(OVERLAY_ID);
    if (o) o.remove();
    document.removeEventListener("keydown", onKey, true);
    els = {};
  }
  async function actExportChapter(fmt) {
    S.exportOpen = false;
    renderExportMenu();
    const pages = chapterPages();
    if (!pages.length) return toast("No pages available to export.", true);
    setBusy(`Exporting chapter (${fmt.toUpperCase()})…`);
    try {
      const headers = { "Content-Type": "application/json" };
      const key = getApiKey();
      if (key) headers.Authorization = "Bearer " + key;
      const chapterName = (S.project && (S.project.chapter_label || S.project.source_filename)) || "manga_chapter";
      const resp = await fetch(getBaseUrl() + "/api/manga/projects/export-chapter", {
        method: "POST",
        headers,
        body: JSON.stringify({
          project_ids: pages.map((p) => p.translated_artifact_id),
          format: fmt,
          chapter_name: chapterName,
        }),
      });
      if (!resp.ok) {
        let msg = "HTTP " + resp.status;
        try { const j = await resp.json(); if (j && j.detail) msg = j.detail; } catch (_) {}
        throw new Error(msg);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const safe = String(chapterName).replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._-]+|[._-]+$/g, "").slice(0, 60) || "manga_chapter";
      const a = el("a", { href: url, download: `${safe}.${fmt}` });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      toast(`Exported ${pages.length} page(s) as ${fmt.toUpperCase()}.`);
    } catch (err) {
      toast("Chapter export failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  async function actApplyStyleToChapter() {
    const b = sel();
    const pages = chapterPages();
    if (!b || !pages.length) return;
    if (!window.confirm(`Apply this bubble style to every bubble across all ${pages.length} page(s) in this chapter and save them?`)) return;
    setBusy(`Applying style across ${pages.length} page(s)…`);
    try {
      const r = await api("/api/manga/projects/apply-style", "POST", {
        project_ids: pages.map((p) => p.translated_artifact_id),
        style: b.style,
      });
      if (S.project) {
        for (const bb of S.project.bubbles) bb.style = JSON.parse(JSON.stringify(b.style));
        await actPreview(true);
        markDirty(false);
        try {
          for (const aid of (r.updated_ids || [])) {
            window.dispatchEvent(new CustomEvent("oa-manga-saved", { detail: { artifactId: aid } }));
          }
        } catch (_) {}
      }
      toast(`Applied style to ${r.updated_count || 0} page(s).`);
    } catch (err) {
      toast("Chapter style apply failed: " + err.message, true);
    } finally {
      setBusy("");
    }
  }
  async function stepChapterPage(delta) {
    const pages = chapterPages();
    if (pages.length < 2 || !S.project) return;
    const idx = pages.findIndex((p) => p.translated_artifact_id === S.project.translated_artifact_id);
    const next = idx + delta;
    if (next < 0 || next >= pages.length) return;
    if (!confirmDiscard()) return;
    await loadProject(pages[next].translated_artifact_id);
  }
  function onKey(e) {
    if (!S.open) return;
    const t = e.target && e.target.tagName;
    if (t === "INPUT" || t === "TEXTAREA" || t === "SELECT") return;
    if (e.key === "Escape") {
      if (S.exportOpen) { S.exportOpen = false; renderExportMenu(); return; }
      e.stopPropagation();
      closeStudio();
    } else if (e.key === "[") {
      e.preventDefault();
      stepChapterPage(-1);
    } else if (e.key === "]") {
      e.preventDefault();
      stepChapterPage(1);
    }
  }

  // ----------------------------------------------------------------- rendering
  function buildShell() {
    els.toast = el("div", { class: "oa-ms-toast" });
    els.busyLbl = el("span", { class: "oa-ms-muted" });
    els.dirty = el("span", { class: "oa-ms-dirty", text: "All changes saved" });

    els.projSel = el("select", { class: "oa-ms-sel auto", title: "Switch page", onchange: async (e) => {
      const id = e.target.value;
      if (!confirmDiscard()) { renderTopbar(); return; }
      await loadProject(id);
    } });
    els.langSel = el("select", { class: "oa-ms-sel auto", title: "Target language", onchange: (e) => {
      if (S.project) { S.project.target_language = e.target.value; markDirty(true); }
    } }, LANGS.map((l) => el("option", { value: l, text: l })));

    els.btnVerify = el("button", { class: "oa-ms-btn warn", text: "🔍 Verify All (AI)", onclick: actVerify });
    els.btnSave = el("button", { class: "oa-ms-btn primary", text: "💾 Re-Render & Save", onclick: actSave });
    els.btnExport = el("button", { class: "oa-ms-btn", text: "⬇ Export ▾", onclick: (e) => { e.stopPropagation(); S.exportOpen = !S.exportOpen; renderExportMenu(); } });
    els.exportMenu = el("div", { class: "oa-ms-expmenu", style: "display:none" });
    const expWrap = el("div", { class: "oa-ms-expwrap" }, els.btnExport, els.exportMenu);

    const top = el("div", { class: "oa-ms-top" },
      el("div", { class: "oa-ms-row" },
        el("button", { class: "oa-ms-btn", text: "← Back to Chat", onclick: closeStudio }),
        el("span", { class: "oa-ms-title", text: "🈳 Manga Translation Studio" }),
        els.projSel, els.langSel),
      el("div", { class: "oa-ms-row" }, els.busyLbl, els.btnVerify, els.btnSave, expWrap));

    // left
    els.canvasBar = el("div", { class: "oa-ms-row", style: "justify-content:space-between" });
    els.splitRow = el("div", { class: "oa-ms-row" });
    els.stage = el("div", { class: "oa-ms-stage" });
    els.filmstrip = el("div", { class: "oa-ms-filmstrip", style: "display:none" });
    const left = el("div", { class: "oa-ms-left" }, els.canvasBar, els.splitRow, els.stage, els.filmstrip,
      el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, els.dirty,
        el("span", { class: "oa-ms-muted", text: "Drag a box to move · corner to resize · [ / ] to flip chapter pages" })));

    // right
    els.tabs = el("div", { class: "oa-ms-tabs" });
    els.pane = el("div", { class: "oa-ms-pane" });
    const right = el("div", { class: "oa-ms-right" }, els.tabs, els.pane);

    els.main = el("div", { class: "oa-ms-main" }, left, right);
    els.root = el("div", { id: OVERLAY_ID, role: "dialog", "aria-label": "Manga Translation Studio" }, top, els.main, els.toast);
    return els.root;
  }

  function renderExportMenu() {
    if (!els.exportMenu) return;
    els.exportMenu.style.display = S.exportOpen ? "flex" : "none";
    if (!S.exportOpen) return;
    const n = chapterPages().length;
    els.exportMenu.textContent = "";
    els.exportMenu.appendChild(el("button", { text: "🖼 Current Page (PNG)", onclick: () => { S.exportOpen = false; renderExportMenu(); actExport(); } }));
    els.exportMenu.appendChild(el("button", { text: `📚 Chapter CBZ (${n} pg)`, onclick: () => actExportChapter("cbz") }));
    els.exportMenu.appendChild(el("button", { text: `📦 Chapter ZIP + Transcript (${n} pg)`, onclick: () => actExportChapter("zip") }));
    els.exportMenu.appendChild(el("button", { text: `📄 Chapter PDF (${n} pg)`, onclick: () => actExportChapter("pdf") }));
  }

  function renderFilmstrip() {
    if (!els.filmstrip) return;
    const pages = chapterPages();
    if (pages.length <= 1) {
      els.filmstrip.style.display = "none";
      return;
    }
    els.filmstrip.style.display = "flex";
    els.filmstrip.textContent = "";
    const curId = S.project ? S.project.translated_artifact_id : "";
    const curIdx = pages.findIndex((p) => p.translated_artifact_id === curId);
    els.filmstrip.appendChild(el("button", { class: "oa-ms-btn", style: "padding:4px 8px;flex-shrink:0", text: "◀ Prev", disabled: curIdx <= 0 ? "disabled" : null, onclick: () => stepChapterPage(-1) }));
    pages.forEach((p, idx) => {
      const active = p.translated_artifact_id === curId;
      const lbl = `P${idx + 1} · ${(p.source_filename || p.translated_filename || "page").slice(0, 18)}`;
      els.filmstrip.appendChild(el("button", {
        class: "oa-ms-fitem" + (active ? " on" : ""),
        title: `${p.source_filename} (${p.bubble_count} bubbles)`,
        text: lbl,
        onclick: async () => {
          if (active || !confirmDiscard()) return;
          await loadProject(p.translated_artifact_id);
        },
      }));
    });
    els.filmstrip.appendChild(el("button", { class: "oa-ms-btn", style: "padding:4px 8px;flex-shrink:0", text: "Next ▶", disabled: curIdx < 0 || curIdx >= pages.length - 1 ? "disabled" : null, onclick: () => stepChapterPage(1) }));
  }

  function renderAll() {
    if (!els.root) return;
    renderTopbar();
    renderExportMenu();
    renderCanvasToolbar();
    renderCanvas();
    renderFilmstrip();
    renderTabs();
    renderPane();
  }

  function renderTopbar() {
    els.projSel.textContent = "";
    if (S.projects.length === 0 && S.project) {
      els.projSel.appendChild(el("option", { value: S.project.project_id, text: S.project.source_filename || S.project.translated_filename }));
    }
    for (const p of S.projects) {
      els.projSel.appendChild(el("option", { value: p.translated_artifact_id, text: `${p.source_filename || p.translated_filename} (${p.bubble_count})`, selected: S.project && p.translated_artifact_id === S.project.translated_artifact_id }));
    }
    if (S.project) els.projSel.value = S.project.translated_artifact_id;
    if (S.project && !LANGS.includes(S.project.target_language)) {
      els.langSel.appendChild(el("option", { value: S.project.target_language, text: S.project.target_language }));
    }
    if (S.project) els.langSel.value = S.project.target_language;
    const has = !!S.project;
    for (const b of [els.btnVerify, els.btnSave, els.btnExport, els.langSel]) b.disabled = !has;
  }

  function renderCanvasToolbar() {
    els.canvasBar.textContent = "";
    const modes = [["translated", "Translated"], ["original", "Original"], ["split", "Split Compare"]];
    const seg = el("div", { class: "oa-ms-seg" }, modes.map(([k, label]) => el("button", { class: S.canvasMode === k ? "on" : "", text: label, onclick: () => { S.canvasMode = k; renderCanvasToolbar(); renderCanvas(); } })));
    els.canvasBar.appendChild(seg);
    els.canvasBar.appendChild(el("div", { class: "oa-ms-row" },
      el("button", { class: "oa-ms-btn" + (S.drawMode ? " primary" : ""), text: S.drawMode ? "✏️ Drag on the page…" : "＋ Draw Bubble", onclick: () => { S.drawMode = !S.drawMode; renderCanvasToolbar(); } }),
      el("label", { class: "oa-ms-chk" }, el("input", { type: "checkbox", checked: S.showBoxes, onchange: (e) => { S.showBoxes = e.target.checked; renderCanvas(); } }), "Boxes")));
    els.splitRow.textContent = "";
    if (S.canvasMode === "split") {
      els.splitRow.appendChild(el("span", { class: "oa-ms-muted", text: "Original" }));
      els.splitRow.appendChild(el("input", { type: "range", min: 5, max: 95, value: S.split, style: "flex:1", oninput: (e) => { S.split = Number(e.target.value); renderCanvas(); } }));
      els.splitRow.appendChild(el("span", { class: "oa-ms-muted", text: "Translated" }));
    }
  }

  function renderCanvas() {
    els.stage.textContent = "";
    const p = S.project;
    if (!p) {
      els.stage.appendChild(el("div", { class: "oa-ms-empty" },
        el("div", { style: "font-size:34px", text: "🈳" }),
        el("div", { style: "font-weight:700;margin:8px 0", text: "No translated manga page selected" }),
        el("div", { text: S.projects.length ? "Pick a translated page from the dropdown above." : "Upload a manga page in chat and ask Hana to translate it — it will appear here for editing." })));
      return;
    }
    const { W, H } = dims();
    const transSrc = S.urls.preview || S.urls.trans;
    els.imgOrig = el("img", { src: S.urls.orig || transSrc, alt: "Original page", draggable: "false" });
    els.imgTrans = el("img", { class: "trans", src: transSrc, alt: "Translated page", draggable: "false", onload: () => { if (!p.image_width) renderBoxes(); } });
    if (S.canvasMode === "original") els.imgTrans.style.display = "none";
    if (S.canvasMode === "split") els.imgTrans.style.clipPath = `inset(0 0 0 ${S.split}%)`;
    els.boxes = el("div", { class: "oa-ms-boxes", style: S.drawMode ? "cursor:crosshair" : "" });
    els.page = el("div", { class: "oa-ms-page", style: `aspect-ratio:${W}/${H};width:min(100%,${Math.round(W * 0.9)}px)` }, els.imgOrig, els.imgTrans, els.boxes);
    if (S.canvasMode === "split") els.page.appendChild(el("div", { class: "oa-ms-splitline", style: `left:${S.split}%` }));
    els.boxes.addEventListener("pointerdown", onCanvasPointerDown);
    els.stage.appendChild(els.page);
    renderBoxes();
  }

  function renderBoxes() {
    if (!els.boxes || !S.project) return;
    els.boxes.textContent = "";
    const { W, H } = dims();
    for (const b of S.project.bubbles) {
      const [x1, y1, x2, y2] = b.bbox;
      const fl = S.flags[b.id] && S.flags[b.id].status === "issue";
      const cls = ["oa-ms-box", b.id === S.selectedId ? "sel" : "", fl ? "flag" : "", b.confidence < 0.7 && !fl ? "low" : "", !b.enabled ? "off" : "", !S.showBoxes && b.id !== S.selectedId ? "hide" : ""].filter(Boolean).join(" ");
      const box = el("div", { class: cls, style: `left:${(x1 / W) * 100}%;top:${(y1 / H) * 100}%;width:${((x2 - x1) / W) * 100}%;height:${((y2 - y1) / H) * 100}%`, title: b.translation });
      if (S.showBoxes || b.id === S.selectedId) {
        box.appendChild(el("span", { class: "oa-ms-tag", text: bubbleIndexLabel(b) + (fl ? " ⚠" : b.verified ? " ✓" : "") }));
      }
      if (b.id === S.selectedId) box.appendChild(el("span", { class: "oa-ms-handle", "data-handle": "1" }));
      box.addEventListener("pointerdown", (e) => onBoxPointerDown(e, b));
      els.boxes.appendChild(box);
    }
  }

  function pageToImg(clientX, clientY) {
    const r = els.page.getBoundingClientRect();
    const { W, H } = dims();
    return [((clientX - r.left) / r.width) * W, ((clientY - r.top) / r.height) * H];
  }
  function onBoxPointerDown(e, b) {
    if (S.drawMode) return;
    e.preventDefault();
    e.stopPropagation();
    const resizing = !!(e.target && e.target.getAttribute && e.target.getAttribute("data-handle"));
    const select = S.selectedId !== b.id;
    S.selectedId = b.id;
    const { W, H } = dims();
    const [sx, sy] = pageToImg(e.clientX, e.clientY);
    const orig = b.bbox.slice();
    let moved = false;
    const onMove = (ev) => {
      const [cx, cy] = pageToImg(ev.clientX, ev.clientY);
      const dx = cx - sx, dy = cy - sy;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (resizing) {
        b.bbox = [orig[0], orig[1], Math.max(orig[0] + 12, Math.min(W, Math.round(orig[2] + dx))), Math.max(orig[1] + 12, Math.min(H, Math.round(orig[3] + dy)))];
      } else {
        const w = orig[2] - orig[0], h = orig[3] - orig[1];
        const nx = Math.max(0, Math.min(W - w, orig[0] + dx)), ny = Math.max(0, Math.min(H - h, orig[1] + dy));
        b.bbox = [Math.round(nx), Math.round(ny), Math.round(nx + w), Math.round(ny + h)];
      }
      renderBoxes();
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) {
        markDirty(true);
        scheduleLivePreview(120);
      }
      renderPane();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    renderBoxes();
    if (select) renderPane();
  }
  function onCanvasPointerDown(e) {
    if (!S.drawMode || e.target !== els.boxes) return;
    e.preventDefault();
    const [sx, sy] = pageToImg(e.clientX, e.clientY);
    const r = els.page.getBoundingClientRect();
    const rect = el("div", { class: "oa-ms-draw" });
    els.boxes.appendChild(rect);
    let cx = sx, cy = sy;
    const draw = () => {
      const x1 = Math.min(sx, cx), y1 = Math.min(sy, cy), x2 = Math.max(sx, cx), y2 = Math.max(sy, cy);
      const { W, H } = dims();
      rect.style.cssText = `left:${(x1 / W) * 100}%;top:${(y1 / H) * 100}%;width:${((x2 - x1) / W) * 100}%;height:${((y2 - y1) / H) * 100}%`;
    };
    const onMove = (ev) => { [cx, cy] = pageToImg(ev.clientX, ev.clientY); draw(); };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      rect.remove();
      void r;
      addBubbleFromRect(Math.min(sx, cx), Math.min(sy, cy), Math.max(sx, cx), Math.max(sy, cy));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function renderTabs() {
    els.tabs.textContent = "";
    for (const [k, label] of [["bubbles", "💬 Bubbles & Verify"], ["style", "🔤 Font & Style"], ["glossary", "📖 Glossary"]]) {
      els.tabs.appendChild(el("button", { class: S.tab === k ? "on" : "", text: label, onclick: () => { S.tab = k; renderTabs(); renderPane(); } }));
    }
  }
  function renderPane() {
    els.pane.textContent = "";
    if (!S.project) {
      els.pane.appendChild(el("div", { class: "oa-ms-empty", text: "Select a translated page to start editing." }));
      return;
    }
    if (S.tab === "bubbles") renderInspector();
    else if (S.tab === "style") renderStylePane();
    else renderGlossaryPane();
  }

  function renderInspector() {
    if (S.tab !== "bubbles") return;
    const p = S.project;
    els.pane.textContent = "";
    const pills = el("div", { class: "oa-ms-pills" }, p.bubbles.map((b) => {
      const fl = S.flags[b.id] && S.flags[b.id].status === "issue";
      return el("button", { class: "oa-ms-pill" + (b.id === S.selectedId ? " on" : "") + (fl && b.id !== S.selectedId ? " flag" : "") + (!b.enabled ? " off" : ""), text: bubbleIndexLabel(b) + (fl ? " ⚠" : b.verified ? " ✓" : ""), onclick: () => { S.selectedId = b.id; renderBoxes(); renderInspector(); } });
    }));
    els.pane.appendChild(el("div", { class: "oa-ms-field" }, el("div", { class: "oa-ms-lbl", text: `Detected speech bubbles (${p.bubbles.length})` }), p.bubbles.length ? pills : el("div", { class: "oa-ms-muted", text: "No bubbles. Use “Draw Bubble” on the page." })));

    const b = sel();
    if (b) {
      const flag = S.flags[b.id];
      const ocr = el("textarea", { class: "oa-ms-ta", rows: "2", oninput: (e) => { b.ocr_text = e.target.value; markDirty(true); } });
      ocr.value = b.ocr_text;
      const rom = el("input", { class: "oa-ms-in", type: "text", maxlength: "2000", placeholder: hasNonLatin(b.ocr_text) ? "Romaji / Latin reading (auto-loading or click Aa Romaji)…" : "Already Latin script", style: "font-style:italic;color:#cbd5e1", oninput: (e) => { b.romanization = e.target.value; markDirty(true); } });
      rom.value = b.romanization || "";
      const tr = el("textarea", { class: "oa-ms-ta", rows: "3", oninput: (e) => { b.translation = e.target.value; markDirty(true); scheduleLivePreview(320); } });
      tr.value = b.translation;
      const fb = el("input", { class: "oa-ms-in", type: "text", maxlength: "500", placeholder: "e.g. Keep “Sensei”, make it more urgent and casual…" });
      const card = el("div", { class: "oa-ms-card" },
        el("div", { class: "oa-ms-row", style: "justify-content:space-between" },
          el("div", { class: "oa-ms-row" }, el("strong", { text: "Bubble " + bubbleIndexLabel(b) }), el("span", { class: "oa-ms-muted", text: "OCR " + Math.round(b.confidence * 100) + "%" + (b.confidence < 0.7 ? " — low, please check" : "") })),
          el("div", { class: "oa-ms-row" },
            el("label", { class: "oa-ms-chk" }, el("input", { type: "checkbox", checked: b.enabled, onchange: (e) => { b.enabled = e.target.checked; markDirty(true); renderAll(); scheduleLivePreview(120); } }), "Active"),
            el("label", { class: "oa-ms-chk" }, el("input", { type: "checkbox", checked: b.verified, onchange: (e) => { b.verified = e.target.checked; renderBoxes(); renderInspector(); } }), "Verified"),
            el("button", { class: "oa-ms-btn danger", text: "🗑", title: "Delete bubble", onclick: () => {
              p.bubbles = p.bubbles.filter((x) => x.id !== b.id);
              S.selectedId = p.bubbles.length ? p.bubbles[0].id : null;
              markDirty(true); renderAll(); scheduleLivePreview(120);
            } }))));
      if (flag && flag.status === "issue") {
        card.appendChild(el("div", { class: "oa-ms-banner" },
          el("strong", { style: "color:#fbbf24", text: "⚠ AI Reviewer flagged an issue" }),
          el("div", { text: flag.reason }),
          flag.suggested ? el("div", { style: "color:#93c5fd;font-weight:600", text: "Suggested: “" + flag.suggested + "”" }) : null,
          flag.suggested ? el("button", { class: "oa-ms-btn primary", style: "align-self:flex-start", text: "✓ Apply Suggestion", onclick: async () => { pushHistory(b, flag.suggested, "AI Reviewer"); b.translation = flag.suggested; delete S.flags[b.id]; markDirty(true); renderAll(); await actPreview(true); toast("Applied suggestion & refreshed preview."); } }) : null,
          el("button", { class: "oa-ms-btn", style: "align-self:flex-start", text: "Dismiss", onclick: () => { delete S.flags[b.id]; renderAll(); } })));
      } else if (flag && flag.status === "ok") {
        card.appendChild(el("div", { class: "oa-ms-banner ok", text: "✓ AI Reviewer: this translation looks good." }));
      }
      card.appendChild(el("div", { class: "oa-ms-field" },
        el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, el("label", { class: "oa-ms-lbl", text: "Original text (editable)" }), el("button", { class: "oa-ms-btn", text: "↻ Re-OCR box", onclick: () => actReOcr(b) })), ocr));
      card.appendChild(el("div", { class: "oa-ms-field" },
        el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, el("label", { class: "oa-ms-lbl", text: "Romaji / Latin reading" }), el("button", { class: "oa-ms-btn", text: "Aa Romaji", title: "Generate Romaji / Pinyin / Latin reading for this bubble", onclick: () => actRomanize([b.id], false) })), rom));
      const hist = ensureHistory(b);
      const histBar = hist.items.length > 1
        ? el("div", { class: "oa-ms-row", style: "gap:4px" },
            el("button", { class: "oa-ms-btn", style: "padding:2px 7px;font-size:11px", text: "◀", title: "Previous translation", disabled: hist.idx <= 0 ? "disabled" : null, onclick: () => jumpHistory(b, hist.idx - 1) }),
            el("button", { class: "oa-ms-btn", style: "padding:2px 8px;font-size:11px", text: `v${hist.idx + 1}/${hist.items.length}`, title: "Show translation history for this bubble", onclick: () => { S.historyOpen = !S.historyOpen; renderInspector(); } }),
            el("button", { class: "oa-ms-btn", style: "padding:2px 7px;font-size:11px", text: "▶", title: "Next translation", disabled: hist.idx >= hist.items.length - 1 ? "disabled" : null, onclick: () => jumpHistory(b, hist.idx + 1) }))
        : null;
      const histDrawer = (hist.items.length > 1 && S.historyOpen)
        ? el("div", { style: "display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:8px;background:rgba(15,23,42,.75);border:1px solid rgba(148,163,184,.18);max-height:150px;overflow:auto" },
            hist.items.map((it, idx) =>
              el("button", {
                type: "button",
                class: "oa-ms-btn",
                style: `justify-content:space-between;text-align:left;padding:5px 8px;font-size:11.5px;${idx === hist.idx ? "border-color:#60a5fa;background:rgba(59,130,246,.22);color:#fff" : ""}`,
                onclick: () => jumpHistory(b, idx),
              },
                el("span", { style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:72%", text: `v${idx + 1}: ${it.text || "(empty)"}` }),
                el("span", { style: "color:#94a3b8;font-size:10.5px;flex-shrink:0", text: it.label }))))
        : null;
      card.appendChild(el("div", { class: "oa-ms-field" },
        el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, el("label", { class: "oa-ms-lbl", text: "Translation" }), histBar),
        tr,
        histDrawer));
      card.appendChild(el("div", { class: "oa-ms-field" },
        el("label", { class: "oa-ms-lbl", text: "Tell Hana what’s wrong (re-translate this bubble only)" }), fb,
        el("button", { class: "oa-ms-btn primary", text: "✨ Regenerate this bubble", onclick: () => actRetranslate([b.id], fb.value.trim()) })));
      els.pane.appendChild(card);
    }

    const allFb = el("input", { class: "oa-ms-in", type: "text", maxlength: "500", placeholder: "Optional note for the whole page, e.g. “speakers are close friends, casual tone”" });
    els.pane.appendChild(el("div", { class: "oa-ms-card" },
      el("div", { class: "oa-ms-lbl", text: "Whole page" }), allFb,
      el("button", { class: "oa-ms-btn", text: "↻ Re-translate all active bubbles", onclick: () => { if (window.confirm("Replace the translation of every active bubble?")) actRetranslate(p.bubbles.filter((x) => x.enabled).map((x) => x.id), allFb.value.trim()); } })));
  }

  function renderStylePane() {
    if (S.tab !== "style") return;
    const b = sel();
    els.pane.textContent = "";
    const scope = el("div", { class: "oa-ms-card" }, el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, el("span", { text: "Apply changes to:" }),
      el("div", { class: "oa-ms-seg" },
        el("button", { class: S.scope === "bubble" ? "on" : "", text: "Selected bubble", onclick: () => { S.scope = "bubble"; renderStylePane(); } }),
        el("button", { class: S.scope === "all" ? "on" : "", text: "All bubbles", onclick: () => { S.scope = "all"; renderStylePane(); } }))));
    els.pane.appendChild(scope);
    if (!b) {
      els.pane.appendChild(el("div", { class: "oa-ms-muted", text: "Select a bubble first." }));
      return;
    }
    // Style Presets Card
    const presetPills = el("div", { class: "oa-ms-pills" }, S.presets.map((pr) => {
      const wrap = el("span", { style: "display:inline-flex;align-items:center;gap:2px" },
        el("button", {
          class: "oa-ms-pill",
          text: pr.name,
          title: "Apply preset",
          onclick: () => applyStyle((s) => Object.assign(s, JSON.parse(JSON.stringify(pr.style)))),
        }));
      if (!pr.builtin) {
        wrap.appendChild(el("button", {
          class: "oa-ms-btn",
          style: "padding:3px 6px;font-size:10px",
          text: "✕",
          title: "Delete custom preset",
          onclick: async () => {
            try {
              await api("/api/manga/style-presets/" + encodeURIComponent(pr.preset_id), "DELETE");
              await loadPresets();
              renderStylePane();
            } catch (err) { toast("Delete failed: " + err.message, true); }
          },
        }));
      }
      return wrap;
    }));
    const pagesCount = chapterPages().length;
    els.pane.appendChild(el("div", { class: "oa-ms-card" },
      el("div", { class: "oa-ms-row", style: "justify-content:space-between" },
        el("span", { class: "oa-ms-lbl", text: "Style Presets" }),
        el("button", {
          class: "oa-ms-btn",
          style: "padding:3px 8px;font-size:11px",
          text: "＋ Save Current",
          onclick: async () => {
            const name = window.prompt("Name for this style preset (e.g. Shout, Thought):");
            if (!name || !name.trim()) return;
            try {
              await api("/api/manga/style-presets", "POST", { name: name.trim(), style: b.style });
              await loadPresets();
              renderStylePane();
              toast("Saved style preset: " + name.trim());
            } catch (err) { toast("Save preset failed: " + err.message, true); }
          },
        })),
      presetPills,
      pagesCount > 1 ? el("button", { class: "oa-ms-btn", text: `✨ Apply Current Style to All ${pagesCount} Chapter Pages`, onclick: actApplyStyleToChapter }) : null));
    const st = b.style;
    const fontSel = el("select", { class: "oa-ms-sel", onchange: (e) => applyStyle((s) => (s.font_id = e.target.value)) },
      el("option", { value: "", text: "Default (auto CJK-friendly)" }),
      S.fonts.map((f) => el("option", { value: f.id, text: f.label + (f.available ? "" : " — not installed"), disabled: !f.available })));
    fontSel.value = st.font_id || "";
    const fileIn = el("input", { type: "file", accept: ".ttf,.otf,.ttc", style: "display:none", onchange: (e) => actUploadFont(e.target.files[0]) });
    const sizeVal = el("span", { class: "oa-ms-muted", text: st.font_size ? st.font_size + "px" : "Auto" });
    const size = el("input", { type: "range", min: "8", max: "72", value: st.font_size || 14, disabled: !st.font_size, oninput: (e) => { sizeVal.textContent = e.target.value + "px"; applyStyleSilent((s) => (s.font_size = Number(e.target.value))); } });
    const auto = el("input", { type: "checkbox", checked: !st.font_size, onchange: (e) => applyStyle((s) => (s.font_size = e.target.checked ? 0 : Number(size.value) || 14)) });
    const color = (key, label) => {
      const on = !!st[key];
      const input = el("input", { type: "color", value: st[key] || "#121216", disabled: !on, style: "width:48px;height:28px;padding:0;border:0;background:none", oninput: (e) => applyStyleSilent((s) => (s[key] = e.target.value)) });
      return el("div", { class: "oa-ms-field" }, el("label", { class: "oa-ms-lbl", text: label }),
        el("div", { class: "oa-ms-row" }, el("label", { class: "oa-ms-chk" }, el("input", { type: "checkbox", checked: !on, onchange: (e) => applyStyle((s) => (s[key] = e.target.checked ? "" : input.value)) }), "Auto"), input));
    };
    const strokeOn = st.stroke_width !== null && st.stroke_width !== undefined;
    const strokeVal = el("span", { class: "oa-ms-muted", text: strokeOn ? st.stroke_width + "px" : "Auto" });
    const stroke = el("input", { type: "range", min: "0", max: "8", value: strokeOn ? st.stroke_width : 2, disabled: !strokeOn, oninput: (e) => { strokeVal.textContent = e.target.value + "px"; applyStyleSilent((s) => (s.stroke_width = Number(e.target.value))); } });
    const align = el("select", { class: "oa-ms-sel", onchange: (e) => applyStyle((s) => (s.align = e.target.value)) }, ["center", "left", "right"].map((a) => el("option", { value: a, text: a[0].toUpperCase() + a.slice(1) })));
    align.value = st.align;
    const erase = el("select", { class: "oa-ms-sel", onchange: (e) => applyStyle((s) => (s.erase_mode = e.target.value)) },
      [["auto", "Auto flood-fill (closed bubbles)"], ["ink_wipe", "Tight ink wipe (keeps artwork)"], ["solid_box", "Solid fill box"], ["none", "No erase (overlay text)"]].map(([v, t]) => el("option", { value: v, text: t })));
    erase.value = st.erase_mode;
    const ls = el("input", { type: "range", min: "0.7", max: "2", step: "0.05", value: st.line_spacing, oninput: (e) => applyStyleSilent((s) => (s.line_spacing = Number(e.target.value))) });

    els.pane.appendChild(el("div", { class: "oa-ms-card" },
      el("div", { class: "oa-ms-field" }, el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, el("label", { class: "oa-ms-lbl", text: "Font" }),
        el("button", { class: "oa-ms-btn", text: "＋ Upload .ttf/.otf", title: "Custom fonts can be added from the host machine (localhost)", onclick: () => fileIn.click() })), fontSel, fileIn),
      el("div", { class: "oa-ms-field" }, el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, el("label", { class: "oa-ms-lbl", text: "Font size" }), el("div", { class: "oa-ms-row" }, el("label", { class: "oa-ms-chk" }, auto, "Auto-fit"), sizeVal)), size),
      el("div", { class: "oa-ms-two" },
        el("div", { class: "oa-ms-field" }, el("label", { class: "oa-ms-lbl", text: "Alignment" }), align),
        el("label", { class: "oa-ms-chk", style: "align-self:flex-end;padding-bottom:6px" }, el("input", { type: "checkbox", checked: st.uppercase, onchange: (e) => applyStyle((s) => (s.uppercase = e.target.checked)) }), "ALL CAPS")),
      el("div", { class: "oa-ms-field" }, el("label", { class: "oa-ms-lbl", text: "Line spacing" }), ls),
      el("div", { class: "oa-ms-two" }, color("text_color", "Text color"), color("bg_color", "Bubble fill")),
      el("div", { class: "oa-ms-two" },
        el("div", { class: "oa-ms-field" }, el("div", { class: "oa-ms-row", style: "justify-content:space-between" }, el("label", { class: "oa-ms-lbl", text: "Outline" }), el("label", { class: "oa-ms-chk" }, el("input", { type: "checkbox", checked: !strokeOn, onchange: (e) => applyStyle((s) => (s.stroke_width = e.target.checked ? null : Number(stroke.value))) }), "Auto"), strokeVal), stroke),
        color("stroke_color", "Outline color")),
      el("div", { class: "oa-ms-field" }, el("label", { class: "oa-ms-lbl", text: "Original text erase mode" }), erase)));
    els.pane.appendChild(el("div", { class: "oa-ms-muted", text: "Live preview updates automatically as you edit text, drag bubbles, or adjust styles. Click “Re-Render & Save” when finished." }));
  }
  function applyStyleSilent(mut) {
    const p = S.project;
    const targets = S.scope === "all" ? p.bubbles : [sel()].filter(Boolean);
    for (const b of targets) mut(b.style);
    markDirty(true);
    scheduleLivePreview(180);
  }

  function renderGlossaryPane() {
    if (S.tab !== "glossary") return;
    const p = S.project;
    els.pane.textContent = "";

    // Shared Series Glossary Card
    const activeSeries = S.series.find((s) => s.series_id === p.series_id) || null;
    const seriesSel = el("select", {
      class: "oa-ms-sel",
      onchange: (e) => {
        p.series_id = e.target.value;
        markDirty(true);
        renderGlossaryPane();
      },
    },
      el("option", { value: "", text: "No series (this page only)" }),
      S.series.map((s) => el("option", { value: s.series_id, text: `${s.name} (${Object.keys(s.glossary || {}).length} terms)` })));
    seriesSel.value = p.series_id || "";

    const seriesCard = el("div", { class: "oa-ms-card" },
      el("div", { class: "oa-ms-row", style: "justify-content:space-between" },
        el("span", { class: "oa-ms-lbl", text: "Shared Series Glossary" }),
        el("div", { class: "oa-ms-row", style: "gap:5px" },
          el("button", {
            class: "oa-ms-btn",
            style: "padding:3px 8px;font-size:11px",
            text: "＋ New Series",
            onclick: async () => {
              const name = window.prompt("Series name (e.g. Frieren, One Piece):");
              if (!name || !name.trim()) return;
              try {
                const r = await api("/api/manga/series", "POST", { name: name.trim(), default_target_language: p.target_language });
                await loadSeries();
                p.series_id = r.series.series_id;
                markDirty(true);
                renderGlossaryPane();
                toast("Created series: " + r.series.name);
              } catch (err) { toast("Create series failed: " + err.message, true); }
            },
          }),
          activeSeries ? el("button", {
            class: "oa-ms-btn danger",
            style: "padding:3px 8px;font-size:11px",
            text: "🗑",
            title: "Delete series glossary",
            onclick: async () => {
              if (!window.confirm(`Delete series "${activeSeries.name}"?`)) return;
              try {
                await api("/api/manga/series/" + encodeURIComponent(activeSeries.series_id), "DELETE");
                p.series_id = "";
                await loadSeries();
                markDirty(true);
                renderGlossaryPane();
              } catch (err) { toast("Delete failed: " + err.message, true); }
            },
          }) : null)),
      seriesSel);

    if (activeSeries) {
      const sSrc = el("input", { class: "oa-ms-in", type: "text", maxlength: "80", placeholder: "Series term (e.g. 先生)" });
      const sDst = el("input", { class: "oa-ms-in", type: "text", maxlength: "80", placeholder: "Locked across all pages" });
      const addSeriesTerm = async () => {
        const k = sSrc.value.trim(), v = sDst.value.trim();
        if (!k || !v) return;
        const nextG = { ...(activeSeries.glossary || {}), [k]: v };
        try {
          await api("/api/manga/series/" + encodeURIComponent(activeSeries.series_id), "PUT", { glossary: nextG });
          await loadSeries();
          renderGlossaryPane();
          toast(`Added "${k}" → "${v}" to ${activeSeries.name}`);
        } catch (err) { toast("Series update failed: " + err.message, true); }
      };
      seriesCard.appendChild(el("div", { class: "oa-ms-two" }, sSrc, sDst));
      seriesCard.appendChild(el("button", { class: "oa-ms-btn primary", style: "align-self:flex-start", text: "Add to Series", onclick: addSeriesTerm }));
      const sEntries = Object.entries(activeSeries.glossary || {});
      seriesCard.appendChild(el("div", { class: "oa-ms-field" }, sEntries.length ? sEntries.map(([k, v]) =>
        el("div", { class: "oa-ms-gloss" },
          el("span", {}, el("span", { class: "oa-ms-badge", text: "SERIES" }), " ", el("strong", { text: k }), " → ", el("span", { style: "color:#93c5fd;font-weight:600", text: v })),
          el("button", {
            class: "oa-ms-btn",
            text: "✕",
            onclick: async () => {
              const nextG = { ...(activeSeries.glossary || {}) };
              delete nextG[k];
              try {
                await api("/api/manga/series/" + encodeURIComponent(activeSeries.series_id), "PUT", { glossary: nextG });
                await loadSeries();
                renderGlossaryPane();
              } catch (err) { toast("Update failed: " + err.message, true); }
            },
          }))) : el("div", { class: "oa-ms-muted", text: "No shared terms in this series yet." })));
    }
    els.pane.appendChild(seriesCard);

    // Page-Only Glossary Card
    const src = el("input", { class: "oa-ms-in", type: "text", maxlength: "80", placeholder: "Original (e.g. 先生)" });
    const dst = el("input", { class: "oa-ms-in", type: "text", maxlength: "80", placeholder: "Locked translation (e.g. Sensei)" });
    const add = () => {
      const k = src.value.trim(), v = dst.value.trim();
      if (!k || !v) return;
      if (Object.keys(p.glossary).length >= 200) return toast("Glossary is full (200 terms).", true);
      p.glossary[k] = v;
      markDirty(true);
      renderGlossaryPane();
    };
    const entries = Object.entries(p.glossary);
    els.pane.appendChild(el("div", { class: "oa-ms-card" },
      el("span", { class: "oa-ms-lbl", text: "This Page Glossary (overrides series)" }),
      el("div", { class: "oa-ms-muted", text: "Lock names, honorifics, and skills for this page. Sent with every re-translation and AI verification." }),
      el("div", { class: "oa-ms-two" }, src, dst),
      el("button", { class: "oa-ms-btn primary", style: "align-self:flex-start", text: "Add Page Term", onclick: add }),
      el("div", { class: "oa-ms-field" }, entries.length ? entries.map(([k, v]) =>
        el("div", { class: "oa-ms-gloss" },
          el("span", {}, el("strong", { text: k }), " → ", el("span", { style: "color:#93c5fd;font-weight:600", text: v })),
          el("div", { class: "oa-ms-row", style: "gap:4px" },
            activeSeries ? el("button", {
              class: "oa-ms-btn",
              style: "padding:3px 7px;font-size:11px",
              text: "↑ Series",
              title: `Promote to ${activeSeries.name}`,
              onclick: async () => {
                const nextG = { ...(activeSeries.glossary || {}), [k]: v };
                try {
                  await api("/api/manga/series/" + encodeURIComponent(activeSeries.series_id), "PUT", { glossary: nextG });
                  delete p.glossary[k];
                  await loadSeries();
                  markDirty(true);
                  renderGlossaryPane();
                  toast(`Promoted "${k}" to ${activeSeries.name}`);
                } catch (err) { toast("Promote failed: " + err.message, true); }
              },
            }) : null,
            el("button", { class: "oa-ms-btn", text: "✕", onclick: () => { delete p.glossary[k]; markDirty(true); renderGlossaryPane(); } })))) : el("div", { class: "oa-ms-muted", text: "No page-specific terms yet." }))));
  }

  // --------------------------------------------------------------------- entry
  async function openStudio(opts) {
    opts = opts || {};
    ensureStyles();
    if (S.open) {
      if (opts.imageUrl || opts.artifactId) {
        const id0 = opts.artifactId || artifactIdFromUrl(opts.imageUrl);
        if (id0 && confirmDiscard()) await loadProject(id0);
      }
      return;
    }
    S.open = true;
    S.tab = "bubbles";
    S.project = null;
    document.body.appendChild(buildShell());
    document.addEventListener("keydown", onKey, true);
    renderAll();
    setBusy("Opening Manga Studio…");
    await Promise.all([loadFonts(), loadProjects(), loadSeries(), loadPresets()]);
    setBusy("");
    const id = opts.artifactId || artifactIdFromUrl(opts.imageUrl) || (S.projects[0] && S.projects[0].translated_artifact_id) || "";
    if (id) await loadProject(id);
    else renderAll();
  }
  window.__oaOpenMangaStudio = openStudio;
})();

