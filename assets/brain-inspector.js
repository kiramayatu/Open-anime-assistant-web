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

    pane.append(top, statusBar, pillsBox, searchIn, dupBox, listBox);
    loadAll();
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

