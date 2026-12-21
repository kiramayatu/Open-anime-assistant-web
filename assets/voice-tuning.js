/**
 * Voice & Mic Calibration + Echo Guard + Custom Word Dictionary UI.
 * Injects cleanly into the existing "Speech & Mic (ASR)" tab in Assistant Studio Settings.
 */
(function () {
  "use strict";

  const CARD_ID = "oa-voice-tuning-card";
  const STYLE_ID = "oa-voice-tuning-style";

  let echoMuteEnabled = true;
  let activeMicStreams = new Set();
  let assistantSpeaking = false;

  function getApiKey() {
    const raw =
      localStorage.getItem("assistantApiKey") ||
      localStorage.getItem("open_assistant_api_key") ||
      "";
    return String(raw).replace(/^['"]+|['"]+$/g, "").trim();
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
    const resp = await fetch(path, opts);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
    return data;
  }

  // Non-invasive Echo Guard: track getUserMedia mic tracks and mute them while Hana speaks
  function applyMicMuteState(muted) {
    for (const stream of Array.from(activeMicStreams)) {
      const tracks = stream.getAudioTracks ? stream.getAudioTracks() : [];
      if (!tracks.length || tracks.every((t) => t.readyState === "ended")) {
        activeMicStreams.delete(stream);
        continue;
      }
      for (const t of tracks) {
        if (t.readyState === "live") t.enabled = !muted;
      }
    }
  }

  try {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && !navigator.mediaDevices.__oaVtHooked) {
      const origGUM = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async function (constraints) {
        const stream = await origGUM(constraints);
        if (constraints && constraints.audio) {
          activeMicStreams.add(stream);
          if (echoMuteEnabled && assistantSpeaking) applyMicMuteState(true);
        }
        return stream;
      };
      navigator.mediaDevices.__oaVtHooked = true;
    }

    // Detect assistant speech start/end via WebSocket events
    const NativeWS = window.WebSocket;
    if (typeof NativeWS === "function" && !NativeWS.__oaVtHooked) {
      const WrappedWS = function (url, protocols) {
        const ws = protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
        try {
          if (String(url || "").indexOf("/client-ws") !== -1) {
            ws.addEventListener("message", (ev) => {
              if (typeof ev.data !== "string") return;
              if (ev.data.indexOf('"type":"audio"') !== -1 || ev.data.indexOf('"type": "audio"') !== -1) {
                assistantSpeaking = true;
                if (echoMuteEnabled) applyMicMuteState(true);
              } else if (
                ev.data.indexOf("conversation-chain-end") !== -1 ||
                ev.data.indexOf("backend-synth-complete") !== -1
              ) {
                assistantSpeaking = false;
                setTimeout(() => {
                  if (!assistantSpeaking) applyMicMuteState(false);
                }, 450);
              }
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
      WrappedWS.__oaVtHooked = true;
      window.WebSocket = WrappedWS;
    }
  } catch (_) {}

  // Load initial echo_mute_while_speaking setting silently
  apiReq("/api/asr/tuning")
    .then((r) => {
      if (r && r.tuning && typeof r.tuning.echo_mute_while_speaking === "boolean") {
        echoMuteEnabled = r.tuning.echo_mute_while_speaking;
      }
    })
    .catch(() => {});

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const s = document.createElement("style");
    s.id = STYLE_ID;
    s.textContent = `
      #${CARD_ID} {
        margin-top: 16px;
        padding: 14px;
        border-radius: 12px;
        background: rgba(15, 23, 42, 0.72);
        border: 1px solid rgba(96, 165, 250, 0.28);
        color: #f1f5f9;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      #${CARD_ID} .vt-row { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
      #${CARD_ID} .vt-btn {
        padding: 6px 11px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.3);
        background: rgba(30,41,59,0.9); color: #e2e8f0; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      #${CARD_ID} .vt-btn.primary { background: linear-gradient(135deg,#2563eb,#4f46e5); border-color: rgba(147,197,253,0.45); color:#fff; }
      #${CARD_ID} .vt-btn:disabled { opacity: 0.55; cursor: default; }
      #${CARD_ID} .vt-in {
        padding: 6px 9px; border-radius: 7px; border: 1px solid rgba(148,163,184,0.28);
        background: rgba(2,6,23,0.65); color: #f8fafc; font-size: 12px; flex: 1; min-width: 100px;
      }
      #${CARD_ID} .vt-meter-wrap {
        width: 100%; height: 10px; border-radius: 999px; background: rgba(2,6,23,0.75);
        border: 1px solid rgba(148,163,184,0.22); overflow: hidden;
      }
      #${CARD_ID} .vt-meter-fill {
        height: 100%; width: 0%; background: linear-gradient(90deg, #22c55e, #eab308, #ef4444);
        transition: width 70ms linear;
      }
    `;
    document.head.appendChild(s);
  }

  function buildCard() {
    ensureStyles();
    const card = document.createElement("div");
    card.id = CARD_ID;

    const title = document.createElement("div");
    title.style.cssText = "font-size:14px;font-weight:700;color:#93c5fd;";
    title.textContent = "🎙️ Voice Accuracy, Mic Calibration & Custom Word Dictionary";

    const status = document.createElement("div");
    status.style.cssText = "font-size:12px;color:#94a3b8;min-height:16px;";
    status.textContent = "Loading ASR tuning…";

    // Mic meter + Auto-Calibrate
    const meterWrap = document.createElement("div");
    meterWrap.className = "vt-meter-wrap";
    const meterFill = document.createElement("div");
    meterFill.className = "vt-meter-fill";
    meterWrap.appendChild(meterFill);

    const calRow = document.createElement("div");
    calRow.className = "vt-row";
    const rmsLabel = document.createElement("span");
    rmsLabel.style.cssText = "font-size:12px;color:#cbd5e1;";
    rmsLabel.textContent = "Noise Gate (min_rms): 0.0045";
    const calBtn = document.createElement("button");
    calBtn.type = "button";
    calBtn.className = "vt-btn primary";
    calBtn.textContent = "🎚️ Auto-Calibrate Room Noise (3s)";
    calRow.append(rmsLabel, calBtn);

    // Echo mute toggle
    const echoLbl = document.createElement("label");
    echoLbl.style.cssText = "display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;";
    const echoChk = document.createElement("input");
    echoChk.type = "checkbox";
    echoChk.checked = echoMuteEnabled;
    echoLbl.append(echoChk, "Auto-mute microphone while Hana is speaking (prevents speaker echo)");

    // Custom Word Corrections editor
    const dictHdr = document.createElement("div");
    dictHdr.style.cssText = "font-size:12px;font-weight:700;color:#cbd5e1;margin-top:4px;";
    dictHdr.textContent = "Custom Pronunciation / Word Corrections (misheard → fixed)";
    const dictList = document.createElement("div");
    dictList.style.cssText = "display:flex;flex-direction:column;gap:6px;";

    const addRow = document.createElement("div");
    addRow.className = "vt-row";
    const srcIn = document.createElement("input");
    srcIn.className = "vt-in";
    srcIn.placeholder = "Misheard word (e.g. hannah)";
    const dstIn = document.createElement("input");
    dstIn.className = "vt-in";
    dstIn.placeholder = "Correct word (e.g. Hana)";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "vt-btn";
    addBtn.textContent = "+ Add";
    addRow.append(srcIn, dstIn, addBtn);

    let state = { min_rms: 0.0045, min_speech_seconds: 0.16, echo_mute_while_speaking: true, custom_corrections: {} };

    function renderDict() {
      dictList.textContent = "";
      const entries = Object.entries(state.custom_corrections || {});
      if (!entries.length) {
        const empty = document.createElement("div");
        empty.style.cssText = "font-size:11.5px;color:#64748b;";
        empty.textContent = "Built-in fixes (Hana, Ollama, vLLM, Tailscale, Live2D, Manga Studio) are already active. Add your own terms below.";
        dictList.appendChild(empty);
        return;
      }
      for (const [k, v] of entries) {
        const r = document.createElement("div");
        r.className = "vt-row";
        const span = document.createElement("span");
        span.style.cssText = "font-size:12px;color:#e2e8f0;";
        span.textContent = `"${k}" → "${v}"`;
        const del = document.createElement("button");
        del.type = "button";
        del.className = "vt-btn";
        del.textContent = "Remove";
        del.addEventListener("click", async () => {
          delete state.custom_corrections[k];
          await persist("Removed word correction.");
        });
        r.append(span, del);
        dictList.appendChild(r);
      }
    }

    async function persist(msg) {
      try {
        const res = await apiReq("/api/asr/tuning", "PUT", state);
        if (res && res.tuning) state = res.tuning;
        echoMuteEnabled = !!state.echo_mute_while_speaking;
        echoChk.checked = echoMuteEnabled;
        rmsLabel.textContent = `Noise Gate (min_rms): ${state.min_rms}`;
        renderDict();
        status.textContent = msg || "Saved ✓";
      } catch (err) {
        status.textContent = "Save failed: " + err.message;
      }
    }

    echoChk.addEventListener("change", () => {
      state.echo_mute_while_speaking = echoChk.checked;
      persist("Echo-mute setting updated ✓");
    });

    addBtn.addEventListener("click", () => {
      const k = srcIn.value.trim();
      const v = dstIn.value.trim();
      if (!k || !v) { status.textContent = "Enter both misheard and corrected words."; return; }
      state.custom_corrections[k] = v;
      srcIn.value = "";
      dstIn.value = "";
      persist(`Added "${k}" → "${v}" ✓`);
    });

    calBtn.addEventListener("click", async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        status.textContent = "Microphone API unavailable in this browser context.";
        return;
      }
      calBtn.disabled = true;
      status.textContent = "Stay quiet for 3 seconds — measuring room & fan noise…";
      let stream = null;
      let ctx = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        src.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        const samples = [];
        const start = performance.now();
        await new Promise((resolve) => {
          function tick() {
            analyser.getFloatTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
            const rms = Math.sqrt(sum / buf.length);
            samples.push(rms);
            meterFill.style.width = Math.min(100, Math.round(rms * 500)) + "%";
            if (performance.now() - start < 3000) requestAnimationFrame(tick);
            else resolve();
          }
          requestAnimationFrame(tick);
        });
        samples.sort((a, b) => a - b);
        const p90 = samples[Math.floor(samples.length * 0.9)] || 0.002;
        state.min_rms = Math.max(0.002, Math.min(0.05, Number((p90 * 2.2).toFixed(5))));
        meterFill.style.width = "0%";
        await persist(`Calibrated noise gate to ${state.min_rms} ✓`);
      } catch (err) {
        status.textContent = "Mic calibration failed: " + err.message;
      } finally {
        if (stream) stream.getTracks().forEach((t) => t.stop());
        if (ctx) ctx.close().catch(() => {});
        calBtn.disabled = false;
      }
    });

    card.append(title, status, meterWrap, calRow, echoLbl, dictHdr, dictList, addRow);

    apiReq("/api/asr/tuning")
      .then((res) => {
        if (res && res.tuning) state = res.tuning;
        echoMuteEnabled = !!state.echo_mute_while_speaking;
        echoChk.checked = echoMuteEnabled;
        rmsLabel.textContent = `Noise Gate (min_rms): ${state.min_rms}`;
        renderDict();
        status.textContent = "Ready · DSP high-pass filter, normalization & hallucination guard active.";
      })
      .catch((err) => {
        status.textContent = "Could not load ASR tuning: " + err.message;
      });

    return card;
  }

  function tryInject() {
    const pane = document.querySelector('[data-studio-content="pane"]');
    if (!pane) return;
    const headingText = (pane.textContent || "").slice(0, 600);
    const isAsrTab =
      headingText.indexOf("Speech") !== -1 &&
      (headingText.indexOf("VAD") !== -1 || headingText.indexOf("Microphone") !== -1 || headingText.indexOf("ASR") !== -1);
    const existing = document.getElementById(CARD_ID);
    if (isAsrTab) {
      if (!existing) pane.appendChild(buildCard());
    } else if (existing) {
      existing.remove();
    }
  }

  const obs = new MutationObserver(() => tryInject());
  if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener("DOMContentLoaded", () => obs.observe(document.body, { childList: true, subtree: true }));
})();
