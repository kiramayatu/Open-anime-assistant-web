/* Open Assistant Web Studio — Visual Memory & Brain Inspector + Chat Memory Provenance Pill */
(function () {
  "use strict";

  try {
    if (new URLSearchParams(window.location.search || "").get("desktopOverlay") === "1") return;
  } catch (_) {}

  const NAV_BTN_ID = "oa-bi-nav-btn";
  const PANE_ID = "oa-bi-pane";
  const STYLE_ID = "oa-bi-style";
  const PROV_ID = "oa-bi-prov-pill";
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
      [data-studio-nav="rail"].oa-bi-active > button:not(#${NAV_BTN_ID}) {
        background: rgba(255,255,255,0.025) !important;
        border-color: transparent !important;
        box-shadow: none !important;
        color: rgba(226,232,240,0.78) !important;
      }
      [data-studio-content="pane"].oa-bi-active > :not(#${PANE_ID}) {
        display: none !important;
      }
      #${NAV_BTN_ID} {
        position: relative; width: 100%; text-align: left;
        padding: 10px 14px 10px 16px; border-radius: 11px;
        border: 1px solid transparent; background: rgba(255,255,255,0.025);
        color: rgba(226,232,240,0.78); cursor: pointer; margin-top: 4px;
      }
      #${NAV_BTN_ID}:hover { background: rgba(255,255,255,0.07); }
      #${NAV_BTN_ID}.oa-bi-selected {
        background: linear-gradient(135deg, rgba(168,85,247,0.22), rgba(59,130,246,0.16)) !important;
        border: 1px solid rgba(192,132,252,0.55) !important;
        color: #f8fafc !important;
      }
      #${PANE_ID} { display: none; flex-direction: column; gap: 13px; color: #e2e8f0; }
      .bi-card {
        border: 1px solid rgba(148,163,184,0.22); background: rgba(15,23,42,0.72);
        border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;
      }
      .bi-card.dup { border-color: rgba(245,158,11,0.55); background: rgba(120,53,15,0.14); }
      .bi-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .bi-pills { display: flex; flex-wrap: wrap; gap: 6px; }
      .bi-pill {
        padding: 4px 10px; border-radius: 999px; border: 1px solid rgba(148,163,184,0.3);
        background: rgba(15,23,42,0.8); color: #cbd5e1; font-size: 11.5px; font-weight: 600; cursor: pointer;
      }
      .bi-pill.on { background: #2563eb; border-color: #60a5fa; color: #fff; }
      .bi-btn {
        padding: 5px 10px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.3);
        background: rgba(30,41,59,0.85); color: #e2e8f0; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      .bi-btn.primary { background: #2563eb; border-color: #3b82f6; color: #fff; }
      .bi-btn.warn { border-color: rgba(245,158,11,0.55); color: #fbbf24; }
      .bi-btn.danger { border-color: rgba(239,68,68,0.5); color: #fca5a5; }
      .bi-in {
        width: 100%; background: rgba(15,23,42,0.95); border: 1px solid rgba(148,163,184,0.28);
        border-radius: 8px; padding: 7px 10px; color: #f8fafc; font-size: 12.5px; font-family: inherit;
      }
      .bi-cat {
        display: inline-flex; padding: 2px 7px; border-radius: 6px; font-size: 10.5px; font-weight: 700;
        text-transform: uppercase; background: rgba(99,102,241,0.22); color: #c7d2fe;
        border: 1px solid rgba(129,140,248,0.35);
      }
      #${PROV_ID} {
        position: fixed; left: 16px; bottom: 76px; z-index: 9500; max-width: 360px;
        background: rgba(15,23,42,0.92); backdrop-filter: blur(12px);
        border: 1px solid rgba(129,140,248,0.45); border-radius: 12px; padding: 7px 11px;
        color: #e2e8f0; font-size: 12px; box-shadow: 0 10px 28px rgba(0,0,0,0.45);
      }
      .bi-prov-list { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; max-height: 200px; overflow-y: auto; }
      .bi-prov-item {
        display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
        padding: 6px 8px; border-radius: 8px; background: rgba(30,41,59,0.75); font-size: 11.5px;
      }
    `;
    document.head.appendChild(st);
  }

  // --------------------------------------------------- Chat Memory Provenance
  function showProvenancePill(memories) {
    if (!Array.isArray(memories) || !memories.length) return;
    ensureStyles();
    let box = document.getElementById(PROV_ID);
    if (!box) {
      box = document.createElement("div");
      box.id = PROV_ID;
      document.body.appendChild(box);
    }
    let expanded = false;
    function draw() {
      box.textContent = "";
      const bar = document.createElement("div");
      bar.className = "bi-row";
      const toggle = document.createElement("button");
      toggle.className = "bi-btn";
      toggle.style.cssText = "padding:2px 8px;font-size:11.5px;background:transparent;border:0;color:#c7d2fe;";
      toggle.textContent = `🧠 Used ${memories.length} memor${memories.length === 1 ? "y" : "ies"} ${expanded ? "▾" : "▸"}`;
      toggle.addEventListener("click", () => { expanded = !expanded; draw(); });
      const closeBtn = document.createElement("button");
      closeBtn.className = "bi-btn";
      closeBtn.style.cssText = "padding:1px 6px;font-size:11px;";
      closeBtn.textContent = "✕";
      closeBtn.addEventListener("click", () => box.remove());
      bar.append(toggle, closeBtn);
      box.appendChild(bar);

      if (expanded) {
        const list = document.createElement("div");
        list.className = "bi-prov-list";
        for (const m of memories) {
          const item = document.createElement("div");
          item.className = "bi-prov-item";
          const txt = document.createElement("span");
          txt.textContent = `[${m.category || "fact"}] ${m.content || ""}`;
          const del = document.createElement("button");
          del.className = "bi-btn danger";
          del.style.cssText = "padding:2px 6px;font-size:10.5px;flex-shrink:0;";
          del.textContent = "Forget";
          del.addEventListener("click", async () => {
            try {
              await apiReq(`/api/brain/memories/${encodeURIComponent(m.memory_id)}`, "DELETE");
              const idx = memories.indexOf(m);
              if (idx >= 0) memories.splice(idx, 1);
              if (!memories.length) box.remove();
              else draw();
            } catch (_) {}
          });
          item.append(txt, del);
          list.appendChild(item);
        }
        box.appendChild(list);
      }
    }
    draw();
  }

  // Hook WebSocket non-invasively for memory-provenance events
  try {
    const NativeWS = window.WebSocket;
    if (typeof NativeWS === "function" && !NativeWS.__oaBiHooked) {
      const WrappedWS = function (url, protocols) {
        const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
        try {
          if (String(url || "").indexOf("/client-ws") !== -1) {
            ws.addEventListener("message", (ev) => {
              if (typeof ev.data !== "string" || ev.data.indexOf("memory-provenance") === -1) return;
              try {
                const msg = JSON.parse(ev.data);
                if (msg && msg.type === "memory-provenance" && Array.isArray(msg.memories)) {
                  showProvenancePill(msg.memories);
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
      WrappedWS.__oaBiHooked = true;
      window.WebSocket = WrappedWS;
    }
  } catch (_) {}

  // ------------------------------------------------ Settings Inspector Panel
  function renderInspectorPane(pane) {
    pane.textContent = "";
    let allMemories = [];
    let selectedCat = "";
    let searchText = "";
    let dupGroups = [];

    const top = document.createElement("div");
    top.className = "bi-row";
    const hdr = document.createElement("div");
    const h = document.createElement("div");
    h.style.cssText = "font-size:17px;font-weight:700;";
    h.textContent = "Visual Memory & Brain Inspector";
    const sub = document.createElement("div");
    sub.style.cssText = "font-size:12px;color:#94a3b8;margin-top:2px;";
    sub.textContent = "Browse memories by category, edit facts inline, and merge duplicates cleanly.";
    hdr.append(h, sub);
    const acts = document.createElement("div");
    acts.style.cssText = "display:flex;gap:6px;";
    const dupBtn = document.createElement("button");
    dupBtn.className = "bi-btn warn";
    dupBtn.textContent = "✨ Find Duplicates";
    const refBtn = document.createElement("button");
    refBtn.className = "bi-btn";
    refBtn.textContent = "↻ Refresh";
    acts.append(dupBtn, refBtn);
    top.append(hdr, acts);

    const statusBar = document.createElement("div");
    statusBar.style.cssText = "font-size:12px;color:#93c5fd;min-height:16px;";
    const pillsBox = document.createElement("div");
    pillsBox.className = "bi-pills";
    const searchIn = document.createElement("input");
    searchIn.className = "bi-in";
    searchIn.placeholder = "Search memories (e.g. GPU, coffee, schedule)…";
    const dupBox = document.createElement("div");
    dupBox.style.cssText = "display:flex;flex-direction:column;gap:8px;";
    const listBox = document.createElement("div");
    listBox.style.cssText = "display:flex;flex-direction:column;gap:8px;";

    function drawList() {
      const counts = {};
      for (const m of allMemories) {
        const c = String(m.category || "fact").toLowerCase();
        counts[c] = (counts[c] || 0) + 1;
      }
      pillsBox.textContent = "";
      const cats = [["", `All (${allMemories.length})`], ...Object.entries(counts).map(([k, v]) => [k, `${k} (${v})`])];
      for (const [k, lbl] of cats) {
        const p = document.createElement("button");
        p.className = "bi-pill" + (selectedCat === k ? " on" : "");
        p.textContent = lbl;
        p.addEventListener("click", () => { selectedCat = k; drawList(); });
        pillsBox.appendChild(p);
      }

      const q = searchText.trim().toLowerCase();
      const filtered = allMemories.filter((m) => {
        if (selectedCat && String(m.category || "fact").toLowerCase() !== selectedCat) return false;
        if (q && !String(m.content || "").toLowerCase().includes(q)) return false;
        return true;
      });
      listBox.textContent = "";
      if (!filtered.length) {
        const empty = document.createElement("div");
        empty.style.cssText = "font-size:12px;color:#94a3b8;padding:10px 0;";
        empty.textContent = "No matching memories found.";
        listBox.appendChild(empty);
        return;
      }
      for (const m of filtered) {
        const card = document.createElement("div");
        card.className = "bi-card";
        const row = document.createElement("div");
        row.className = "bi-row";
        const badge = document.createElement("span");
        badge.className = "bi-cat";
        badge.textContent = (m.pinned ? "📌 " : "") + (m.category || "fact");
        const btns = document.createElement("div");
        btns.style.cssText = "display:flex;gap:5px;";
        const editBtn = document.createElement("button");
        editBtn.className = "bi-btn";
        editBtn.textContent = "✏ Edit";
        editBtn.addEventListener("click", async () => {
          const next = window.prompt("Edit memory:", m.content || "");
          if (next === null || !next.trim()) return;
          try {
            await apiReq(`/api/brain/memories/${encodeURIComponent(m.memory_id)}`, "PATCH", { content: next.trim() });
            statusBar.textContent = "Memory updated ✓";
            loadAll();
          } catch (err) { statusBar.textContent = "Update failed: " + err.message; }
        });
        const delBtn = document.createElement("button");
        delBtn.className = "bi-btn danger";
        delBtn.textContent = "Forget";
        delBtn.addEventListener("click", async () => {
          try {
            await apiReq(`/api/brain/memories/${encodeURIComponent(m.memory_id)}`, "DELETE");
            statusBar.textContent = "Memory forgotten.";
            loadAll();
          } catch (err) { statusBar.textContent = "Delete failed: " + err.message; }
        });
        btns.append(editBtn, delBtn);
        row.append(badge, btns);
        const body = document.createElement("div");
        body.style.cssText = "font-size:13px;line-height:1.45;color:#f1f5f9;";
        body.textContent = m.content || "";
        card.append(row, body);
        listBox.appendChild(card);
      }
    }

    function drawDuplicates() {
      dupBox.textContent = "";
      for (const g of dupGroups) {
        const card = document.createElement("div");
        card.className = "bi-card dup";
        const title = document.createElement("div");
        title.style.cssText = "font-size:12px;font-weight:700;color:#fbbf24;";
        title.textContent = `⚠ ${g.memories.length} overlapping memories (${Math.round((g.similarity || 0) * 100)}% similar)`;
        card.appendChild(title);
        for (const m of g.memories) {
          const line = document.createElement("div");
          line.style.cssText = "font-size:12px;color:#cbd5e1;";
          line.textContent = `• [${m.category}] ${m.content}`;
          card.appendChild(line);
        }
        const mergedIn = document.createElement("input");
        mergedIn.className = "bi-in";
        mergedIn.value = g.suggested_content || "";
        const mergeBtn = document.createElement("button");
        mergeBtn.className = "bi-btn primary";
        mergeBtn.style.alignSelf = "flex-start";
        mergeBtn.textContent = "✓ Merge & Keep";
        mergeBtn.addEventListener("click", async () => {
          const keepId = g.suggested_keep_id;
          const dropIds = g.memories.map((m) => m.memory_id).filter((id) => id !== keepId);
          try {
            await apiReq("/api/brain/memories/merge", "POST", {
              keep_id: keepId,
              drop_ids: dropIds,
              merged_content: mergedIn.value.trim(),
            });
            dupGroups = dupGroups.filter((x) => x !== g);
            statusBar.textContent = "Merged duplicate memories ✓";
            drawDuplicates();
            loadAll();
          } catch (err) { statusBar.textContent = "Merge failed: " + err.message; }
        });
        card.append(mergedIn, mergeBtn);
        dupBox.appendChild(card);
      }
    }

    async function loadAll() {
      try {
        const res = await apiReq("/api/brain/memories");
        allMemories = Array.isArray(res?.memories) ? res.memories : [];
        drawList();
      } catch (err) {
        statusBar.textContent = "Could not load memories: " + err.message;
      }
    }

    searchIn.addEventListener("input", () => { searchText = searchIn.value; drawList(); });
    refBtn.addEventListener("click", loadAll);
    dupBtn.addEventListener("click", async () => {
      statusBar.textContent = "Scanning for duplicate or overlapping memories…";
      try {
        const res = await apiReq("/api/brain/memories/duplicates");
        dupGroups = Array.isArray(res?.groups) ? res.groups : [];
        statusBar.textContent = dupGroups.length
          ? `Found ${dupGroups.length} duplicate cluster(s) below.`
          : "No duplicate memories found ✓";
        drawDuplicates();
      } catch (err) {
        statusBar.textContent = "Duplicate scan failed: " + err.message;
      }
    });

    pane.append(top, statusBar);

    // Sub-tab switcher: Memories & Duplicates | Chat Backup & Cloud Import
    const subTabs = document.createElement("div");
    subTabs.className = "bi-pills";
    const tabMemBtn = document.createElement("button");
    tabMemBtn.className = "bi-pill on";
    tabMemBtn.textContent = "🧠 Memories & Duplicates";
    const tabImpBtn = document.createElement("button");
    tabImpBtn.className = "bi-pill";
    tabImpBtn.textContent = "📦 Chat Backup & Cloud Import";
    subTabs.append(tabMemBtn, tabImpBtn);

    const memWrap = document.createElement("div");
    memWrap.style.cssText = "display:flex;flex-direction:column;gap:10px;";
    memWrap.append(pillsBox, searchIn, dupBox, listBox);

    const impWrap = document.createElement("div");
    impWrap.style.cssText = "display:none;flex-direction:column;gap:12px;";
    buildBackupImportSection(impWrap, statusBar, loadAll);

    tabMemBtn.addEventListener("click", () => {
      tabMemBtn.classList.add("on"); tabImpBtn.classList.remove("on");
      memWrap.style.display = "flex"; impWrap.style.display = "none";
      dupBtn.style.display = "";
    });
    tabImpBtn.addEventListener("click", () => {
      tabImpBtn.classList.add("on"); tabMemBtn.classList.remove("on");
      memWrap.style.display = "none"; impWrap.style.display = "flex";
      dupBtn.style.display = "none";
    });

    pane.append(subTabs, memWrap, impWrap);
    loadAll();
  }

  function buildBackupImportSection(container, statusBar, onBrainUpdated) {
    // 1. Export / Backup Hana's Chats
    const expCard = document.createElement("div");
    expCard.className = "bi-card";
    const expTitle = document.createElement("div");
    expTitle.style.cssText = "font-weight:700;font-size:13.5px;";
    expTitle.textContent = "Backup Hana's Chat History";
    const expSub = document.createElement("div");
    expSub.style.cssText = "font-size:12px;color:#94a3b8;";
    expSub.textContent = "Download all conversations for the active character as portable JSON (re-importable) or readable Markdown.";
    const expRow = document.createElement("div");
    expRow.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;";

    async function downloadExport(fmt, ext) {
      statusBar.textContent = `Exporting chat history (${fmt.toUpperCase()})…`;
      try {
        const headers = {};
        const key = getApiKey();
        if (key) headers.Authorization = "Bearer " + key;
        const resp = await fetch(getBaseUrl() + `/api/chat-history/export?format=${encodeURIComponent(fmt)}`, { headers });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `hana_chat_backup.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2500);
        statusBar.textContent = `Exported hana_chat_backup.${ext} ✓`;
      } catch (err) {
        statusBar.textContent = "Export failed: " + err.message;
      }
    }

    const btnJson = document.createElement("button");
    btnJson.className = "bi-btn primary";
    btnJson.textContent = "⬇ Export All Chats (JSON)";
    btnJson.addEventListener("click", () => downloadExport("json", "json"));
    const btnMd = document.createElement("button");
    btnMd.className = "bi-btn";
    btnMd.textContent = "⬇ Export Readable Markdown (.md)";
    btnMd.addEventListener("click", () => downloadExport("markdown", "md"));
    expRow.append(btnJson, btnMd);
    expCard.append(expTitle, expSub, expRow);

    // 2. Import from ChatGPT / Claude / Gemini / Other AI + Distill to Memories & Skills
    const impCard = document.createElement("div");
    impCard.className = "bi-card";
    const impTitle = document.createElement("div");
    impTitle.style.cssText = "font-weight:700;font-size:13.5px;";
    impTitle.textContent = "Import from ChatGPT, Claude, Gemini, or Other Agents";
    const impSub = document.createElement("div");
    impSub.style.cssText = "font-size:12px;color:#94a3b8;";
    impSub.textContent = "Upload conversations.json (ChatGPT/Claude), Gemini JSON, Open Assistant backup, or a .txt/.md transcript. Hana can save the chats and distill your facts & workflows into Memories and Skills.";

    const fileIn = document.createElement("input");
    fileIn.type = "file";
    fileIn.accept = ".json,.md,.txt";
    fileIn.className = "bi-in";

    const previewBox = document.createElement("div");
    previewBox.style.cssText = "display:flex;flex-direction:column;gap:8px;";
    const reviewBox = document.createElement("div");
    reviewBox.style.cssText = "display:flex;flex-direction:column;gap:8px;";

    let loadedFile = null; // { filename, b64, convs, selected: Set }

    fileIn.addEventListener("change", async () => {
      const f = fileIn.files && fileIn.files[0];
      if (!f) return;
      if (f.size > 25 * 1024 * 1024) {
        statusBar.textContent = "File exceeds the 25 MB limit.";
        return;
      }
      statusBar.textContent = `Parsing ${f.name}…`;
      previewBox.textContent = "";
      reviewBox.textContent = "";
      try {
        const buf = new Uint8Array(await f.arrayBuffer());
        let bin = "";
        for (let i = 0; i < buf.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        }
        const b64 = btoa(bin);
        const parsed = await apiReq("/api/chat-history/parse", "POST", { filename: f.name, data_base64: b64 });
        loadedFile = {
          filename: f.name,
          b64,
          convs: parsed.conversations || [],
          selected: new Set((parsed.conversations || []).map((c) => c.temp_id)),
        };
        statusBar.textContent = `Detected ${parsed.detected_format.toUpperCase()} export · ${parsed.conversation_count} conversation(s) (${parsed.total_messages} messages).`;
        renderParsedPreview();
      } catch (err) {
        statusBar.textContent = "Parse failed: " + err.message;
      }
    });

    function renderParsedPreview() {
      previewBox.textContent = "";
      if (!loadedFile) return;
      const optRow = document.createElement("div");
      optRow.style.cssText = "display:flex;gap:14px;flex-wrap:wrap;font-size:12px;";
      const chkHist = document.createElement("input");
      chkHist.type = "checkbox"; chkHist.checked = true;
      const lblHist = document.createElement("label");
      lblHist.style.cssText = "display:flex;align-items:center;gap:5px;cursor:pointer;";
      lblHist.append(chkHist, "Save into Hana's Chat History");

      const chkBrain = document.createElement("input");
      chkBrain.type = "checkbox"; chkBrain.checked = true;
      const lblBrain = document.createElement("label");
      lblBrain.style.cssText = "display:flex;align-items:center;gap:5px;cursor:pointer;";
      lblBrain.append(chkBrain, "Analyze & Extract Memories + Skills (AI)");
      optRow.append(lblHist, lblBrain);

      const list = document.createElement("div");
      list.style.cssText = "display:flex;flex-direction:column;gap:4px;max-height:170px;overflow-y:auto;padding:6px;border-radius:8px;background:rgba(2,6,23,0.45);border:1px solid rgba(148,163,184,0.18);";
      for (const c of loadedFile.convs) {
        const row = document.createElement("label");
        row.style.cssText = "display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;padding:3px 4px;";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = loadedFile.selected.has(c.temp_id);
        cb.addEventListener("change", () => {
          if (cb.checked) loadedFile.selected.add(c.temp_id);
          else loadedFile.selected.delete(c.temp_id);
        });
        const txt = document.createElement("span");
        txt.textContent = `${c.title} (${c.message_count} msgs)`;
        row.append(cb, txt);
        list.appendChild(row);
      }

      const runBtn = document.createElement("button");
      runBtn.className = "bi-btn primary";
      runBtn.style.alignSelf = "flex-start";
      runBtn.textContent = "✨ Import & Analyze Selected";
      runBtn.addEventListener("click", async () => {
        const ids = Array.from(loadedFile.selected);
        if (!ids.length) { statusBar.textContent = "Select at least one conversation."; return; }
        runBtn.disabled = true;
        statusBar.textContent = chkBrain.checked
          ? "Importing chats & analyzing for memories and skills (this may take ~15–30s)…"
          : "Importing selected chats…";
        try {
          const res = await apiReq("/api/chat-history/import", "POST", {
            filename: loadedFile.filename,
            data_base64: loadedFile.b64,
            selected_ids: ids,
            save_to_history: chkHist.checked,
            analyze_brain: chkBrain.checked,
          });
          const mems = (res.analysis && res.analysis.memories) || [];
          const sks = (res.analysis && res.analysis.skills) || [];
          statusBar.textContent = `Imported ${res.imported_history_count} chat(s) · Extracted ${mems.length} memory candidate(s) & ${sks.length} skill candidate(s).`;
          if (mems.length || sks.length) {
            renderDistilledReview(mems, sks);
          } else {
            reviewBox.textContent = "";
          }
        } catch (err) {
          statusBar.textContent = "Import failed: " + err.message;
        } finally {
          runBtn.disabled = false;
        }
      });

      previewBox.append(optRow, list, runBtn);
    }

    function renderDistilledReview(mems, sks) {
      reviewBox.textContent = "";
      const card = document.createElement("div");
      card.className = "bi-card";
      card.style.borderColor = "rgba(96,165,250,0.45)";
      const title = document.createElement("div");
      title.style.cssText = "font-weight:700;font-size:13.5px;color:#93c5fd;";
      title.textContent = "Review & Approve Extracted Memories & Skills";
      card.appendChild(title);

      const memChecks = [];
      if (mems.length) {
        const ml = document.createElement("div");
        ml.style.cssText = "font-size:11.5px;font-weight:700;color:#94a3b8;text-transform:uppercase;";
        ml.textContent = `Candidate Memories (${mems.length})`;
        card.appendChild(ml);
        for (const m of mems) {
          const row = document.createElement("div");
          row.style.cssText = "display:flex;align-items:center;gap:8px;";
          const cb = document.createElement("input");
          cb.type = "checkbox"; cb.checked = true;
          const cat = document.createElement("span");
          cat.className = "bi-cat";
          cat.textContent = m.category || "profile";
          const inp = document.createElement("input");
          inp.className = "bi-in";
          inp.value = m.content || "";
          row.append(cb, cat, inp);
          card.appendChild(row);
          memChecks.push({ cb, inp, category: m.category || "profile" });
        }
      }

      const skillChecks = [];
      if (sks.length) {
        const sl = document.createElement("div");
        sl.style.cssText = "font-size:11.5px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin-top:6px;";
        sl.textContent = `Candidate Skills (${sks.length})`;
        card.appendChild(sl);
        for (const s of sks) {
          const verdict = (s.security && s.security.verdict) || "safe";
          const blocked = verdict === "blocked";
          const warning = verdict === "warning" || verdict === "caution";
          const row = document.createElement("div");
          row.className = "bi-card";
          if (blocked) row.style.borderColor = "rgba(239,68,68,0.55)";
          else if (warning) row.style.borderColor = "rgba(245,158,11,0.55)";
          const topR = document.createElement("div");
          topR.className = "bi-row";
          const lbl = document.createElement("label");
          lbl.style.cssText = "display:flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;cursor:pointer;";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = !blocked && !warning;
          cb.disabled = blocked;
          lbl.append(cb, s.name);
          const badge = document.createElement("span");
          badge.className = "bi-cat";
          badge.textContent = blocked ? "🛑 Blocked" : warning ? "⚠ Warning" : "✓ Safe";
          topR.append(lbl, badge);
          const desc = document.createElement("div");
          desc.style.cssText = "font-size:11.5px;color:#cbd5e1;white-space:pre-wrap;";
          desc.textContent = s.instructions || s.description || "";
          row.append(topR, desc);
          card.appendChild(row);
          skillChecks.push({ cb, skill: s });
        }
      }

      const saveBtn = document.createElement("button");
      saveBtn.className = "bi-btn primary";
      saveBtn.style.alignSelf = "flex-start";
      saveBtn.textContent = "💾 Save Approved to Hana's Brain";
      saveBtn.addEventListener("click", async () => {
        const approvedMems = memChecks
          .filter((x) => x.cb.checked && x.inp.value.trim())
          .map((x) => ({ category: x.category, content: x.inp.value.trim() }));
        const approvedSkills = skillChecks
          .filter((x) => x.cb.checked && !x.cb.disabled)
          .map((x) => x.skill);
        if (!approvedMems.length && !approvedSkills.length) {
          statusBar.textContent = "Nothing selected to save.";
          return;
        }
        saveBtn.disabled = true;
        try {
          const r = await apiReq("/api/chat-history/commit-brain", "POST", {
            memories: approvedMems,
            skills: approvedSkills,
          });
          statusBar.textContent = `Saved ${r.saved_memories} memory(ies) & ${r.saved_skills} skill(s) to Hana's Brain ✓`;
          reviewBox.textContent = "";
          if (typeof onBrainUpdated === "function") onBrainUpdated();
        } catch (err) {
          statusBar.textContent = "Save failed: " + err.message;
        } finally {
          saveBtn.disabled = false;
        }
      });
      card.appendChild(saveBtn);
      reviewBox.appendChild(card);
    }

    impCard.append(impTitle, impSub, fileIn, previewBox, reviewBox);
    container.append(expCard, impCard);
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
    rail.classList.add("oa-bi-active");
    contentPane.classList.add("oa-bi-active");
    let pane = document.getElementById(PANE_ID);
    if (!pane) {
      pane = document.createElement("div");
      pane.id = PANE_ID;
      contentPane.appendChild(pane);
    }
    pane.style.display = "flex";
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.add("oa-bi-selected");
    renderInspectorPane(pane);
  }

  function hidePane(rail, contentPane) {
    if (!active) return;
    active = false;
    const pane = document.getElementById(PANE_ID);
    if (pane) pane.style.display = "none";
    if (rail) rail.classList.remove("oa-bi-active");
    if (contentPane) contentPane.classList.remove("oa-bi-active");
    const btn = document.getElementById(NAV_BTN_ID);
    if (btn) btn.classList.remove("oa-bi-selected");
  }

  function injectNav() {
    const rail = document.querySelector('[data-studio-nav="rail"]');
    const contentPane = document.querySelector('[data-studio-content="pane"]');
    if (!rail || !contentPane) { active = false; return; }
    ensureStyles();
    if (!rail.dataset.biRailWired) {
      rail.dataset.biRailWired = "1";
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
    t.textContent = "Brain Inspector";
    const s = document.createElement("div");
    s.style.cssText = "font-size:11px;color:rgba(148,163,184,0.65);margin-top:2px;line-height:1.2;";
    s.textContent = "Categories & Duplicates";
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

