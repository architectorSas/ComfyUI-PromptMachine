import { app } from "../../../scripts/app.js";
import { api } from "../../../scripts/api.js";

const SECTIONS = ["quality","character","outfit","pose","environment","lighting","extra","negative"];
const OPTS = ["delimiter","seed","dedupe_tags","clean_whitespace","style_preset"];

function fetchApi(path, opts) {
  try { if (api && api.fetchApi) return api.fetchApi(path, opts); } catch (e) {}
  return fetch(path, opts);
}



// ---------------- snippet hover preview card ----------------
const TIP = { el: null, row: null, cur: null, showT: 0, hideT: 0, previews: {} };

function apiUrl(path) {
  try { if (api && api.apiURL) return api.apiURL(path); } catch (e) {}
  return path;
}

async function loadPreviews() {
  try {
    const r = await fetchApi("/promptmachine/snippet_previews");
    TIP.previews = r.ok ? (await r.json()) || {} : {};
  } catch (e) { TIP.previews = {}; }
  try {
    if (TIP.el && TIP.el.style.display !== "none" && TIP.cur) { fillTipImage(TIP.cur.section, TIP.cur.name); if (TIP.row) placeTip(TIP.row); }
  } catch (e) {}
}

function buildTip() {
  if (TIP.el) return TIP.el;
  const t = el("div", { position: "fixed", zIndex: 100001, display: "none", flexDirection: "column", width: "340px",
    maxWidth: "calc(100vw - 8px)", maxHeight: "calc(100vh - 8px)", background: "var(--comfy-menu-bg, #202020)",
    color: "var(--fg-color, #ddd)", border: "1px solid var(--border-color, #4e4e4e)", borderRadius: "6px",
    boxShadow: "0 6px 20px rgba(0,0,0,.7)", font: "12px sans-serif", overflow: "hidden" });
  TIP.name = el("div", { padding: "6px 8px", fontWeight: "bold", color: "#9cf", background: "var(--comfy-input-bg, #2a2a2a)",
    borderBottom: "1px solid #444", wordBreak: "break-word" });
  TIP.text = el("div", { padding: "6px 8px", whiteSpace: "pre-wrap", wordBreak: "break-word", overflowY: "auto",
    maxHeight: "30vh", lineHeight: "1.35", userSelect: "text" });
  TIP.imgWrap = el("div", { padding: "0 8px 6px", display: "flex", justifyContent: "center", alignItems: "center" });
  TIP.img = el("img", { maxWidth: "100%", maxHeight: "45vh", objectFit: "contain", borderRadius: "4px", display: "block" });
  TIP.imgWrap.append(TIP.img);
  TIP.note = el("div", { padding: "0 8px 6px", opacity: ".55", fontSize: "11px" });
  TIP.hint = el("div", { padding: "4px 8px", opacity: ".45", fontSize: "10px", borderTop: "1px solid #333" }, "Click: append  |  Shift+Click: replace");
  t.append(TIP.name, TIP.text, TIP.imgWrap, TIP.note, TIP.hint);
  t.addEventListener("mouseenter", () => clearTimeout(TIP.hideT));
  t.addEventListener("mouseleave", () => scheduleHideTip());
  t.addEventListener("mousedown", (e) => { e.stopPropagation(); });
  document.body.appendChild(t);
  TIP.el = t;
  return t;
}

function viewUrl(info) {
  const q = new URLSearchParams({ filename: info.filename, subfolder: info.subfolder || "", type: info.type || "output" });
  return apiUrl("/view?" + q.toString());
}

function fillTipImage(section, name) {
  const info = ((TIP.previews || {})[section] || {})[name];
  const img = TIP.img;
  img.onload = () => { if (TIP.row) placeTip(TIP.row); };
  img.onerror = null;
  if (!info || (!info.filename && !info.thumb_ok)) {
    img.removeAttribute("src"); TIP.imgWrap.style.display = "none";
    TIP.note.textContent = "No preview yet - images generated with this snippet will appear here";
    TIP.note.style.display = "block";
    return;
  }
  TIP.note.style.display = "none";
  TIP.imgWrap.style.display = "flex";
  const fallback = info.filename ? viewUrl(info) : null;
  let usedFallback = false;
  img.onerror = () => {
    if (fallback && !usedFallback) { usedFallback = true; img.src = fallback; return; }
    TIP.imgWrap.style.display = "none";
    TIP.note.textContent = "Preview image is no longer available";
    TIP.note.style.display = "block";
    if (TIP.row) placeTip(TIP.row);
  };
  if (info.thumb_ok) img.src = apiUrl("/promptmachine/snippet_thumb?section=" + encodeURIComponent(section) +
    "&name=" + encodeURIComponent(name) + "&t=" + (info.updated || ""));
  else { usedFallback = true; img.src = fallback; }
}

function placeTip(row) {
  try {
    const t = TIP.el; if (!t || !P.el) return;
    const rr = row.getBoundingClientRect(), pr = P.el.getBoundingClientRect();
    const tw = t.offsetWidth || 340, th = t.offsetHeight || 200;
    let left = pr.right + 6;
    if (left + tw > window.innerWidth - 4) left = pr.left - tw - 6;
    if (left < 4) {
      left = rr.right + 6;
      if (left + tw > window.innerWidth - 4) left = Math.max(4, window.innerWidth - tw - 4);
    }
    let top = rr.top;
    if (top + th > window.innerHeight - 4) top = window.innerHeight - th - 4;
    if (top < 4) top = 4;
    t.style.left = Math.round(left) + "px"; t.style.top = Math.round(top) + "px";
  } catch (e) {}
}

function scheduleTip(row, section, name, txt) {
  clearTimeout(TIP.hideT);
  clearTimeout(TIP.showT);
  const visible = TIP.el && TIP.el.style.display !== "none";
  TIP.showT = setTimeout(() => showTip(row, section, name, txt), visible ? 60 : 220);
}

function showTip(row, section, name, txt) {
  try {
    if (!P.el || P.el.style.display === "none" || !document.body.contains(row)) return;
    buildTip();
    TIP.row = row; TIP.cur = { section, name };
    TIP.name.textContent = name;
    TIP.text.textContent = txt;
    TIP.text.scrollTop = 0;
    fillTipImage(section, name);
    TIP.el.style.visibility = "hidden";
    TIP.el.style.display = "flex";
    placeTip(row);
    TIP.el.style.visibility = "visible";
  } catch (e) {}
}

function scheduleHideTip() {
  clearTimeout(TIP.showT);
  clearTimeout(TIP.hideT);
  TIP.hideT = setTimeout(() => hideTip(false), 180);
}

function hideTip(now) {
  clearTimeout(TIP.showT);
  if (now) clearTimeout(TIP.hideT);
  try {
    if (!now && TIP.el && TIP.el.matches(":hover")) return;
    if (!now && TIP.row && document.body.contains(TIP.row) && TIP.row.matches(":hover")) return;
  } catch (e) {}
  if (TIP.el) TIP.el.style.display = "none";
  TIP.row = null; TIP.cur = null;
}

try {
  document.addEventListener("scroll", (e) => {
    try { if (TIP.el && TIP.el.contains(e.target)) return; if (P.list && (e.target === P.list || P.list.contains(e.target))) hideTip(true); } catch (err) {}
  }, true);
  window.addEventListener("resize", () => hideTip(true));
} catch (e) {}

// ---------------- tracking generated images for snippet previews ----------------
const SESS = { lastOutput: null, lastAny: null, runs: {} };

function pmGraphs() {
  const out = [], seen = new Set();
  const add = (g) => { if (g && !seen.has(g)) { seen.add(g); out.push(g); } };
  try { add(app.rootGraph); } catch (e) {}
  try { add(app.graph); } catch (e) {}
  try {
    const root = app.rootGraph || app.graph;
    const sg = root && root.subgraphs;
    if (sg && sg.forEach) sg.forEach((g) => add(g));
  } catch (e) {}
  return out;
}

function collectPMNodes() {
  const nodes = [], seen = new Set();
  for (const g of pmGraphs()) {
    for (const n of g._nodes || g.nodes || []) {
      if (!n || seen.has(n) || (n.comfyClass !== "PromptMachine" && n.type !== "PromptMachine")) continue;
      seen.add(n);
      if (n.mode === 2 || n.mode === 4) continue;
      const sl = nodeSlots(n);
      if (sl) { nodes.push({ slots: sl.map((q) => [q.cat, q.text]) }); continue; }
      const d = {};
      for (const s of SECTIONS) {
        const x = (n.widgets || []).find((y) => y.name === s);
        if (!x) continue;
        let v = x.value;
        try { if (x.inputEl && typeof x.inputEl.value === "string") v = x.inputEl.value; } catch (e) {}
        if (typeof v === "string") d[s] = v;
      }
      nodes.push(d);
    }
  }
  return nodes;
}

function pickImage(imgs) {
  const list = (imgs || []).filter((x) => x && typeof x === "object" && x.filename);
  if (!list.length) return null;
  const outs = list.filter((x) => (x.type || "output") === "output");
  const use = outs.length ? outs : list;
  const im = use[use.length - 1];
  return { filename: String(im.filename), subfolder: String(im.subfolder || ""), type: String(im.type || "output") };
}

async function postPreview(promptId, img, nodes) {
  try {
    const r = await fetchApi("/promptmachine/snippet_previews", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt_id: promptId || "", image: img, nodes: nodes || [] }) });
    if (r.ok && P.el && P.el.style.display !== "none") loadPreviews();
  } catch (e) {}
}

try {
  api.addEventListener("execution_start", (e) => {
    try {
      const id = e.detail && e.detail.prompt_id;
      if (id) SESS.runs[id] = { nodes: collectPMNodes(), best: null };
    } catch (err) {}
  });
  api.addEventListener("executed", (e) => {
    try {
      const d = e.detail || {};
      const img = pickImage(d.output && d.output.images);
      if (!img) return;
      const id = d.prompt_id || "";
      const run = SESS.runs[id] || (SESS.runs[id] = { nodes: collectPMNodes(), best: null });
      // session's most recent image (prefer the saved output of the same run over a temp preview)
      if (img.type === "output" || !SESS.lastAny || SESS.lastAny.__pid !== id || SESS.lastAny.type !== "output") {
        SESS.lastAny = Object.assign({ __pid: id }, img);
      }
      if (img.type === "output") SESS.lastOutput = Object.assign({ __pid: id }, img);
      // per run: keep the final saved image over temp previews
      if (run.best && run.best.type === "output" && img.type !== "output") return;
      run.best = img;
      postPreview(id, img, run.nodes);
    } catch (err) {}
  });
  const cleanup = (e) => {
    try {
      const id = e.detail && e.detail.prompt_id;
      setTimeout(() => { if (id) delete SESS.runs[id]; }, 60000);
    } catch (err) {}
  };
  api.addEventListener("execution_success", cleanup);
  api.addEventListener("execution_error", cleanup);
} catch (e) { console.warn("[PromptMachine] preview tracking", e); }

// ---------------- side panel (snippets + autocomplete) ----------------
const P = { el: null, ta: null, node: null, section: null, items: [], sel: 0, snippets: {}, raf: 0, timer: null };

function el(tag, style, text) {
  const e = document.createElement(tag);
  if (style) Object.assign(e.style, style);
  if (text != null) e.textContent = text;
  return e;
}

function buildPanel() {
  if (P.el) return P.el;
  const p = el("div", { position: "fixed", zIndex: 100000, width: "280px", maxHeight: "70vh", display: "none",
    flexDirection: "column", background: "var(--comfy-menu-bg, #202020)", color: "var(--fg-color, #ddd)",
    border: "1px solid var(--border-color, #4e4e4e)", borderRadius: "6px", boxShadow: "0 4px 16px rgba(0,0,0,.6)",
    font: "12px sans-serif", overflow: "hidden" });
  const head = el("div", { display: "flex", alignItems: "center", gap: "6px", padding: "6px 8px",
    background: "var(--comfy-input-bg, #2a2a2a)", borderBottom: "1px solid #444" });
  P.title = el("b", { flex: "1", textTransform: "capitalize" }, "");
  const save = el("button", { background: "#3a5a8a", color: "#fff", border: "none", borderRadius: "4px",
    padding: "3px 8px", cursor: "pointer", fontSize: "11px" }, "Save current");
  save.addEventListener("click", saveCurrent);
  const x = el("button", { background: "transparent", color: "#bbb", border: "none", cursor: "pointer", fontSize: "16px", lineHeight: "1", padding: "0 2px" }, "\u2715");
  x.title = "Close";
  x.addEventListener("click", (e) => { e.stopPropagation(); const t = P.ta; closePanel(); try { t && t.blur(); } catch (er) {} });
  head.append(P.title, save, x);
  P.search = el("input", { margin: "6px 8px", padding: "4px 6px", background: "#151515", color: "#ddd",
    border: "1px solid #444", borderRadius: "4px", fontSize: "12px" });
  P.search.placeholder = "Filter snippets...";
  P.search.addEventListener("input", renderSnippets);
  P.list = el("div", { overflowY: "auto", maxHeight: "35vh", padding: "0 4px" });
  P.sugHead = el("div", { padding: "4px 8px", opacity: ".6", borderTop: "1px solid #444", marginTop: "4px" }, "Tags");
  P.sug = el("div", { overflowY: "auto", maxHeight: "30vh", padding: "0 4px 4px" });
  p.append(head, P.search, P.list, P.sugHead, P.sug);
  // keep textarea focus when clicking panel (except the search box)
  p.addEventListener("mousedown", (e) => { if (e.target !== P.search) e.preventDefault(); });
  document.body.appendChild(p);
  document.addEventListener("mousedown", (e) => {
    try { if (TIP.el && TIP.el.contains(e.target)) return; } catch (err) {}
    try { if (P.el && P.el.style.display !== "none" && !P.el.contains(e.target) && e.target !== P.ta) closePanel(); } catch (err) {}
  }, true);
  P.el = p;
  return p;
}

function positionPanel() {
  try {
    if (!P.el || P.el.style.display === "none" || !P.ta) return;
    if (!document.body.contains(P.ta) || P.ta.offsetParent === null) return closePanel();
    const tr = P.ta.getBoundingClientRect();
    let left = tr.right + 12;
    try {
      const c = app.canvas, ds = c.ds, cr = c.canvas.getBoundingClientRect();
      left = (P.node.pos[0] + P.node.size[0] + ds.offset[0]) * ds.scale + cr.left + 12;
    } catch (e) {}
    const w = P.el.offsetWidth || 280;
    if (left + w > window.innerWidth - 4) left = Math.max(4, window.innerWidth - w - 4);
    let top = Math.max(4, Math.min(tr.top, window.innerHeight - 120));
    P.el.style.left = left + "px"; P.el.style.top = top + "px";
  } catch (e) {}
  P.raf = requestAnimationFrame(positionPanel);
}

async function openPanel(node, ta, section) {
  try {
    buildPanel();
    if (P.ta !== ta) { P.search.value = ""; P.items = []; }
    P.node = node; P.ta = ta; P.section = section;
    P.title.textContent = section;
    P.el.style.display = "flex";
    cancelAnimationFrame(P.raf); positionPanel();
    renderSuggestions();
    loadPreviews();
    await loadSnippets();
  } catch (e) { console.warn("[PromptMachine] panel", e); }
}

function closePanel() {
  try { if (P.el) P.el.style.display = "none"; cancelAnimationFrame(P.raf); P.items = []; P.ta = null; } catch (e) {}
  try { hideTip(true); } catch (e) {}
}

async function loadSnippets() {
  try {
    const r = await fetchApi("/promptmachine/snippets?section=" + encodeURIComponent(P.section));
    P.snippets = r.ok ? await r.json() : {};
  } catch (e) { P.snippets = {}; }
  renderSnippets();
}

function setTaValue(ta, v, caret) {
  ta.value = v;
  if (caret != null) ta.setSelectionRange(caret, caret);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  ta.dispatchEvent(new Event("change", { bubbles: true }));
}

function renderSnippets() {
  try {
    const f = (P.search.value || "").toLowerCase();
    hideTip(true);
    P.list.innerHTML = "";
    const names = Object.keys(P.snippets || {}).sort((a, b) => a.localeCompare(b))
      .filter((n) => !f || n.toLowerCase().includes(f) || String(P.snippets[n]).toLowerCase().includes(f));
    if (!names.length) { P.list.append(el("div", { padding: "6px", opacity: ".5" }, "No saved snippets for this section")); return; }
    for (const n of names) {
      const txt = String(P.snippets[n] || "");
      const row = el("div", { display: "flex", gap: "6px", padding: "5px 6px", margin: "2px 0", borderRadius: "4px",
        cursor: "pointer", background: "#2b2b2b" });
      // no native title: the hover card (showTip) shows the full text + last generated image
      const body = el("div", { flex: "1", minWidth: "0" });
      body.append(el("div", { fontWeight: "bold", color: "#9cf" }, n),
        el("div", { opacity: ".7", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, txt));
      const x = el("span", { color: "#f77", padding: "0 4px", fontWeight: "bold" }, "\u00d7");
      x.title = "Delete";
      x.addEventListener("click", async (e) => {
        e.stopPropagation();
        try {
          if (!confirm('Delete snippet "' + n + '"?')) return;
          await fetchApi("/promptmachine/snippets", { method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ section: P.section, name: n }) });
          await loadSnippets();
        } catch (err) {}
      });
      row.addEventListener("mouseenter", () => { row.style.background = "#3a3a3a"; scheduleTip(row, P.section, n, txt); });
      row.addEventListener("mouseleave", () => { row.style.background = "#2b2b2b"; scheduleHideTip(); });
      row.addEventListener("click", (e) => {
        hideTip(true);
        try {
          const ta = P.ta; if (!ta) return;
          if (e.shiftKey || !ta.value.trim()) setTaValue(ta, txt, txt.length);
          else {
            const base = ta.value.replace(/[\s,]+$/, "");
            const v = base + ", " + txt; setTaValue(ta, v, v.length);
          }
          ta.focus();
        } catch (err) {}
      });
      row.append(body, x);
      P.list.append(row);
    }
  } catch (e) {}
}

async function saveCurrent() {
  try {
    const ta = P.ta; if (!ta) return;
    const name = prompt("Save " + P.section + " snippet as:"); if (!name) return;
    await fetchApi("/promptmachine/snippets", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section: P.section, name, text: ta.value }) });
    try {
      const img = SESS.lastOutput || SESS.lastAny;
      if (img) {
        await fetchApi("/promptmachine/snippet_previews/attach", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ section: P.section, name: name.trim(), image: img }) });
      }
    } catch (err) {}
    await loadPreviews();
    await loadSnippets();
    ta.focus();
  } catch (e) { console.warn(e); }
}

function renderSuggestions() {
  try {
    P.sug.innerHTML = "";
    P.sugHead.style.display = P.items.length ? "block" : "none";
    P.items.forEach((it, i) => {
      const row = el("div", { padding: "3px 6px", cursor: "pointer", display: "flex", justifyContent: "space-between",
        gap: "10px", borderRadius: "3px", background: i === P.sel ? "#3a5a8a" : "transparent" });
      const cnt = it.wildcard ? "wildcard" : (it.count >= 1000 ? (it.count / 1000).toFixed(1) + "k" : String(it.count || ""));
      row.append(el("span", null, it.tag), el("span", { opacity: ".6" }, cnt));
      row.addEventListener("click", () => { P.sel = i; insertTag(); });
      P.sug.append(row);
      if (i === P.sel) try { row.scrollIntoView({ block: "nearest" }); } catch (e) {}
    });
  } catch (e) {}
}

function currentToken(ta) {
  const pos = ta.selectionStart, v = ta.value;
  let s = pos;
  while (s > 0 && !",\n".includes(v[s - 1])) s--;
  return { start: s, end: pos, text: v.slice(s, pos).replace(/^\s+/, "") };
}

function insertTag() {
  try {
    const ta = P.ta, it = P.items[P.sel]; if (!ta || !it) return;
    const t = currentToken(ta);
    const tag = it.wildcard ? it.tag : it.tag.replace(/_/g, " ").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    const before = ta.value.slice(0, t.start), after = ta.value.slice(t.end);
    const lead = before && !/[\s\n]$/.test(before) ? " " : "";
    const ins = lead + tag + ", ";
    P.items = []; renderSuggestions();
    setTaValue(ta, before + ins + after, (before + ins).length);
    ta.focus();
  } catch (e) { console.warn("[PromptMachine]", e); }
}

function makeResizable(ta, node, section) {
  const w = (node.widgets || []).find((x) => x.name === section);
  if (!w) return;
  ta.style.resize = "vertical"; ta.style.minHeight = "30px";
  const key = "pm_h_" + section;
  node.properties = node.properties || {};
  let h = node.properties[key] || 0;
  const apply = () => {
    if (h) { ta.style.height = h + "px"; ta.style.flex = "none"; }
    w.computeSize = (width) => [width, (h || ta.offsetHeight || 50) + 10];
    w.options = w.options || {};
    if (h) { w.options.getMinHeight = () => h + 10; w.options.getMaxHeight = () => h + 10; w.options.getHeight = () => h + 10; }
  };
  apply();
  let t;
  new ResizeObserver(() => {
    if (!ta.__pmDrag) return;
    clearTimeout(t);
    t = setTimeout(() => {
      h = Math.round(ta.offsetHeight); node.properties[key] = h; apply();
      try { const sz = node.computeSize(); node.setSize([node.size[0], sz[1]]); node.setDirtyCanvas(true, true); } catch (e) {}
    }, 120);
  }).observe(ta);
  ta.addEventListener("pointerdown", (e) => { const r = ta.getBoundingClientRect(); if (e.clientY > r.bottom - 16 && e.clientX > r.right - 16) ta.__pmDrag = true; });
  window.addEventListener("pointerup", () => { setTimeout(() => (ta.__pmDrag = false), 300); });
}

function attachAutocomplete(ta, node, section) {
  if (!ta || ta.__pmAC) return;
  ta.__pmAC = true;
  try { if (!ta.placeholder) ta.placeholder = section; ta.title = section; } catch (e) {}
  const sec = () => ta.__pmSection || section;
  if (!ta.__pmSlot) { try { makeResizable(ta, node, section); } catch (e) { console.warn("[PromptMachine] resize", e); } }
  ta.addEventListener("focus", () => openPanel(node, ta, sec()));
  ta.addEventListener("click", () => { if (P.ta !== ta || P.el.style.display === "none") openPanel(node, ta, sec()); });
  ta.addEventListener("input", (e) => {
    if (e && e.isTrusted === false) return;
    if (P.ta !== ta) openPanel(node, ta, sec());
    clearTimeout(P.timer);
    P.timer = setTimeout(async () => {
      try {
        const q = currentToken(ta).text;
        if (q.length < 2) { P.items = []; return renderSuggestions(); }
        const r = await fetchApi("/promptmachine/autocomplete?q=" + encodeURIComponent(q));
        P.items = await r.json(); P.sel = 0; renderSuggestions();
      } catch (err) { P.items = []; renderSuggestions(); }
    }, 120);
  });
  ta.addEventListener("keydown", (e) => {
    try {
      if (P.ta !== ta) return;
      if (e.key === "Escape") { if (P.items.length) { P.items = []; renderSuggestions(); } else closePanel(); }
      else if (!P.items.length) return;
      else if (e.key === "ArrowDown") { P.sel = (P.sel + 1) % P.items.length; renderSuggestions(); }
      else if (e.key === "ArrowUp") { P.sel = (P.sel - 1 + P.items.length) % P.items.length; renderSuggestions(); }
      else if (e.key === "Enter" || e.key === "Tab") insertTag();
      else return;
      e.preventDefault(); e.stopPropagation();
    } catch (err) {}
  }, true);
}


// ---------------- dynamic category slots ----------------
// dropdown order; "face" after pose, "camera" before extra, "negative" last
const SLOT_CATS = ["quality", "character", "outfit", "pose", "face", "environment", "lighting", "camera", "extra", "negative"];
const MIN_SLOTS = 1, MAX_SLOTS = 20;
const LEGACY_FIELDS = ["quality", "character", "outfit", "pose", "environment", "lighting", "extra", "negative"];

function legacyLayout(node) {
  return LEGACY_FIELDS.map((k) => { const x = w(node, k); return { cat: k, text: x && x.value != null ? String(x.value) : "" }; });
}

function parseSlotsJson(s) {
  try {
    if (s == null) return null;
    let d = s;
    if (typeof s === "string") { if (!s.trim()) return null; d = JSON.parse(s); }
    if (d && !Array.isArray(d) && Array.isArray(d.slots)) d = d.slots;
    if (!Array.isArray(d) || !d.length) return null;
    const out = [];
    for (const it of d.slice(0, MAX_SLOTS)) {
      let cat, text;
      if (Array.isArray(it) && it.length >= 2) { cat = it[0]; text = it[1]; }
      else if (it && typeof it === "object") { cat = it.cat != null ? it.cat : it.category; text = it.text; }
      else continue;
      cat = String(cat || "extra").trim().toLowerCase();
      if (!SLOT_CATS.includes(cat)) cat = "extra";
      out.push({ cat, text: text == null ? "" : String(text) });
    }
    return out.length ? out : null;
  } catch (e) { return null; }
}

function isLegacyLayout(slots) {
  return slots.length === LEGACY_FIELDS.length && slots.every((s, i) => s.cat === LEGACY_FIELDS[i]);
}

// NOTE: never change widget.type here. In frontend 1.55.x the visibility state of a widget is
// re-derived from its type/options when the node is registered in the graph, so a temporary
// type "hidden" set in onNodeCreated comes back as hidden later. Only the hidden flag is used.
function hideWidget(x) {
  if (!x) return;
  x.__pmHidden = true;
  try { x.hidden = true; } catch (e) {}
  try { if (x.options) x.options.hidden = true; } catch (e) {}
  x.__pmOrig = x.__pmOrig || { computeSize: x.computeSize };
  x.computeSize = () => [0, -4];
  try { const e = x.inputEl || x.element; if (e && e.style.display !== "none") { e.__pmDisp = e.style.display; e.style.display = "none"; } } catch (e) {}
}

function showWidget(x) {
  if (!x) return;
  x.__pmHidden = false;
  try { x.hidden = false; } catch (e) {}
  try { if (x.options) x.options.hidden = false; } catch (e) {}
  try { if (x.__pmOrig) { if (x.__pmOrig.computeSize) x.computeSize = x.__pmOrig.computeSize; else delete x.computeSize; } } catch (e) {}
  try { const e = x.inputEl || x.element; if (e) e.style.display = e.__pmDisp || ""; } catch (e) {}
}

// Re-apply the intended visibility (guards against the frontend re-deriving widget state).
function enforceVisibility(node) {
  try {
    const sj = w(node, "slots_json");
    if (sj && !sj.hidden) hideWidget(sj);
    if (node.__pmSlotsActive) {
      for (const k of LEGACY_FIELDS) { const x = w(node, k); if (x && !x.hidden) hideWidget(x); }
      const dw = node.__pmSlotsWidget; if (dw && dw.hidden) showWidget(dw);
    } else if (node.__pmSlotsReady) {
      const dw = node.__pmSlotsWidget; if (dw && !dw.hidden) hideWidget(dw);
    }
  } catch (e) {}
}

// Write the slot state back into widgets: slots_json ("" when the layout is the legacy one)
// and the legacy named fields (first slot of each category) so old presets/tools still see values.
function syncSlots(node) {
  try {
    const slots = node.__pmSlots; if (!slots) return;
    const sj = w(node, "slots_json");
    const legacy = isLegacyLayout(slots);
    if (sj) sj.value = legacy ? "" : JSON.stringify({ v: 1, slots: slots.map((s) => ({ cat: s.cat, text: s.text })) });
    for (const k of LEGACY_FIELDS) {
      const x = w(node, k); if (!x) continue;
      const s = slots.find((q) => q.cat === k);
      const v = s ? s.text : "";
      if (x.value !== v) {
        x.value = v;
        if (!node.__pmSlotsActive) { try { if (x.inputEl) x.inputEl.value = v; } catch (e) {} }
      }
    }
    node.setDirtyCanvas && node.setDirtyCanvas(true, true);
  } catch (e) { console.warn("[PromptMachine] sync slots", e); }
}

function slotsBoxHeight(node) {
  if (!node.__pmSlotsActive) return 0;
  const box = node.__pmSlotsBox;
  let h = 0;
  // sum of slot rows (box.scrollHeight is unreliable: the box is stretched to the widget height)
  try {
    if (box && box.children.length && box.offsetHeight) {
      const cs = getComputedStyle(box);
      h = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const gap = parseFloat(cs.rowGap || cs.gap) || 0;
      [...box.children].forEach((c, i) => { h += c.offsetHeight + (i ? gap : 0); });
    }
  } catch (e) {}
  if (!h) {
    // not laid out yet: estimate from slot count and stored heights
    const slots = node.__pmSlots || [];
    const hs = (node.properties && Array.isArray(node.properties.pm_slot_h)) ? node.properties.pm_slot_h : [];
    h = 4;
    for (let i = 0; i < Math.max(1, slots.length); i++) h += 22 + (hs[i] || 48) + 4;
  }
  return h + 8;
}

function fitNode(node, again) {
  try {
    enforceVisibility(node);
    const sz = node.computeSize();
    const width = Math.max(node.size[0], sz[0]);
    node.setSize([width, sz[1]]);
    node.setDirtyCanvas(true, true);
    try { app.graph && app.graph.setDirtyCanvas(true, true); } catch (e) {}
    // the frontend applies DOM-widget layout asynchronously; re-fit once it settled
    if (!again) {
      clearTimeout(node.__pmFitT);
      node.__pmFitT = setTimeout(() => fitNode(node, true), 250);
    }
  } catch (e) {}
}

function slotBtn(label, title, style) {
  const b = el("button", Object.assign({ background: "transparent", color: "#bbb", border: "1px solid #444", borderRadius: "3px",
    cursor: "pointer", fontSize: "11px", lineHeight: "1", padding: "2px 5px" }, style || {}), label);
  b.title = title;
  b.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
  return b;
}

function setupSlots(node) {
  if (node.__pmSlotsReady) return;
  node.__pmSlotsReady = true;
  try {
    const sj = w(node, "slots_json");
    if (sj) { hideWidget(sj); }
    node.__pmSlotsActive = false;
    node.__pmSlots = null;

    const box = el("div", { display: "flex", flexDirection: "column", gap: "4px", width: "100%", font: "12px sans-serif",
      color: "var(--fg-color, #ddd)", padding: "2px 0" });
    node.__pmSlotsBox = box;
    let dw = null;
    try {
      dw = node.addDOMWidget("pm_slots", "pm_slots", box, { serialize: false, hideOnZoom: false,
        getMinHeight: () => slotsBoxHeight(node),
        getHeight: () => slotsBoxHeight(node),
        getMaxHeight: () => slotsBoxHeight(node) });
    } catch (e) { console.warn("[PromptMachine] addDOMWidget", e); }
    if (!dw) { node.__pmSlotsReady = false; return; }
    dw.serialize = false;
    dw.options = dw.options || {}; dw.options.serialize = false;
    node.__pmSlotsWidget = dw;
    // move the slots widget to the top of the node (it is not serialized, and the frontend
    // stores widgets_values compacted / by name, so the order of saved values is unaffected)
    try { const i = node.widgets.indexOf(dw); if (i > 0) { node.widgets.splice(i, 1); node.widgets.unshift(dw); } } catch (e) {}

    const bar = el("div", { display: "flex", gap: "6px", alignItems: "center", margin: "2px 0" });
    const addBtn = slotBtn("+ add slot", "Add a text slot", { background: "#3a5a8a", color: "#fff", border: "none", padding: "3px 8px" });
    const legacyBtn = slotBtn("legacy fields", "Show the original fixed fields (quality..negative)", { marginLeft: "auto", opacity: ".7" });
    bar.append(addBtn, legacyBtn);
    node.__pmSlotsBar = bar;
    try {
      const bw = node.addDOMWidget("pm_slots_bar", "pm_slots_bar", bar, { serialize: false,
        getMinHeight: () => 24, getMaxHeight: () => 24 });
      bw.serialize = false; bw.options = bw.options || {}; bw.options.serialize = false;
    } catch (e) {}

    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!node.__pmSlotsActive) activateSlots(node);
      const slots = node.__pmSlots;
      if (slots.length >= MAX_SLOTS) return;
      slots.push({ cat: "extra", text: "" });
      syncSlots(node); renderSlots(node); fitNode(node);
    });
    legacyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (node.__pmSlotsActive) deactivateSlots(node); else { node.__pmUserLegacy = false; activateSlots(node); }
    });

    // slot editor is the default UI; values are loaded later by configure -> reloadSlots
    const parsed = sj ? parseSlotsJson(sj.value) : null;
    node.__pmSlots = parsed || legacyLayout(node);
    activateSlots(node, true);
    for (const ms of [0, 100, 300, 1000]) setTimeout(() => { reloadSlots(node); enforceVisibility(node); fitNode(node); }, ms);

    const onConf = node.onConfigure;
    node.onConfigure = function () {
      const r = onConf ? onConf.apply(this, arguments) : undefined;
      setTimeout(() => reloadSlots(node), 0);
      return r;
    };
  } catch (e) { console.warn("[PromptMachine] slots setup", e); }
}

function updateBar(node) {
  try {
    const bar = node.__pmSlotsBar; if (!bar) return;
    const legacyBtn = bar.children[1];
    legacyBtn.textContent = node.__pmSlotsActive ? "show fixed fields" : "use slot editor";
    legacyBtn.title = node.__pmSlotsActive ? "Switch back to the original fixed fields (quality..negative)" : "Switch to editable category slots";
    bar.children[0].style.display = node.__pmSlotsActive && node.__pmSlots && node.__pmSlots.length >= MAX_SLOTS ? "none" : "";
  } catch (e) {}
}

function reloadSlots(node) {
  try {
    const sj = w(node, "slots_json");
    hideWidget(sj);
    const parsed = sj ? parseSlotsJson(sj.value) : null;
    if (parsed) {
      node.__pmSlots = parsed;
      if (!node.__pmSlotsActive) activateSlots(node, true); else { renderSlots(node); fitNode(node); }
    } else if (node.__pmSlotsActive) {
      // legacy layout: mirror the fixed fields
      node.__pmSlots = legacyLayout(node);
      renderSlots(node);
    } else if (node.__pmSlots && !node.__pmUserLegacy) {
      node.__pmSlots = legacyLayout(node);
      activateSlots(node, true);
    }
  } catch (e) {}
}

function activateSlots(node, keepParsed) {
  try {
    if (!keepParsed || !node.__pmSlots) node.__pmSlots = legacyLayout(node);
    node.__pmSlotsActive = true;
    for (const k of LEGACY_FIELDS) hideWidget(w(node, k));
    showWidget(node.__pmSlotsWidget);
    syncSlots(node);
    renderSlots(node);
    updateBar(node);
    fitNode(node);
  } catch (e) { console.warn("[PromptMachine] activate slots", e); }
}

function deactivateSlots(node, silent) {
  try {
    if (!silent && node.__pmSlots && !isLegacyLayout(node.__pmSlots)) {
      if (!confirm("Switch to the fixed fields? Slot categories/extra slots will be dropped; each fixed field keeps the text of the first slot with its category.")) return;
    }
    syncSlots(node);
    node.__pmSlotsActive = false;
    node.__pmUserLegacy = true;
    for (const k of LEGACY_FIELDS) {
      const x = w(node, k); showWidget(x);
      try { if (x && x.inputEl) x.inputEl.value = x.value; } catch (e) {}
    }
    hideWidget(node.__pmSlotsWidget);
    const sj = w(node, "slots_json"); if (sj) sj.value = "";
    closePanel();
    updateBar(node);
    fitNode(node);
    scanTextareas(node);
  } catch (e) {}
}

function renderSlots(node) {
  const box = node.__pmSlotsBox, slots = node.__pmSlots;
  if (!box || !slots) return;
  if (P.ta && P.node === node && P.ta.__pmSlot) closePanel();
  box.innerHTML = "";
  node.properties = node.properties || {};
  const heights = Array.isArray(node.properties.pm_slot_h) ? node.properties.pm_slot_h : [];
  slots.forEach((s, i) => {
    const wrap = el("div", { display: "flex", flexDirection: "column", gap: "2px" });
    const head = el("div", { display: "flex", alignItems: "center", gap: "4px" });
    head.append(el("span", { opacity: ".5", fontSize: "10px", minWidth: "12px" }, String(i + 1)));
    const sel = el("select", { background: "var(--comfy-input-bg, #2a2a2a)", color: s.cat === "negative" ? "#f9a" : "#9cf",
      border: "1px solid #444", borderRadius: "3px", fontSize: "11px", padding: "1px 2px", cursor: "pointer", textTransform: "capitalize" });
    for (const c of SLOT_CATS) { const o = el("option", null, c); o.value = c; sel.append(o); }
    sel.value = s.cat;
    sel.title = "Category: chooses the snippet library and whether the slot goes to positive or negative";
    sel.addEventListener("mousedown", (e) => e.stopPropagation());
    sel.addEventListener("change", () => {
      s.cat = sel.value;
      sel.style.color = s.cat === "negative" ? "#f9a" : "#9cf";
      ta.__pmSection = s.cat;
      try { ta.placeholder = s.cat; ta.title = s.cat; } catch (e) {}
      if (P.ta === ta) { P.section = s.cat; P.title.textContent = s.cat; loadSnippets(); }
      syncSlots(node);
    });
    const up = slotBtn("\u25b2", "Move up");
    const down = slotBtn("\u25bc", "Move down");
    const rm = slotBtn("\u2212", "Remove slot", { color: "#f77", fontWeight: "bold" });
    up.disabled = i === 0; down.disabled = i === slots.length - 1; rm.disabled = slots.length <= MIN_SLOTS;
    for (const b of [up, down, rm]) if (b.disabled) { b.style.opacity = ".3"; b.style.cursor = "default"; }
    up.addEventListener("click", (e) => { e.stopPropagation(); if (i > 0) { [slots[i - 1], slots[i]] = [slots[i], slots[i - 1]]; swapH(node, i, i - 1); syncSlots(node); renderSlots(node); } });
    down.addEventListener("click", (e) => { e.stopPropagation(); if (i < slots.length - 1) { [slots[i + 1], slots[i]] = [slots[i], slots[i + 1]]; swapH(node, i, i + 1); syncSlots(node); renderSlots(node); } });
    rm.addEventListener("click", (e) => {
      e.stopPropagation();
      if (slots.length <= MIN_SLOTS) return;
      if (s.text && s.text.trim() && !confirm("Remove slot " + (i + 1) + " (" + s.cat + ")?")) return;
      slots.splice(i, 1);
      try { if (Array.isArray(node.properties.pm_slot_h)) node.properties.pm_slot_h.splice(i, 1); } catch (er) {}
      syncSlots(node); renderSlots(node); updateBar(node); fitNode(node);
    });
    head.append(sel, el("span", { flex: "1" }), up, down, rm);

    const ta = el("textarea", { width: "100%", boxSizing: "border-box", minHeight: "30px", resize: "vertical",
      background: "var(--comfy-input-bg, #222)", color: "var(--input-text, #ddd)", border: "1px solid #444",
      borderRadius: "4px", padding: "4px", font: "12px sans-serif" });
    ta.value = s.text;
    ta.rows = 2;
    if (heights[i]) ta.style.height = heights[i] + "px";
    ta.__pmSlot = s;
    ta.__pmSection = s.cat;
    ta.spellcheck = false;
    ta.addEventListener("input", () => { s.text = ta.value; syncSlots(node); });
    ta.addEventListener("change", () => { s.text = ta.value; syncSlots(node); });
    let drag = false;
    ta.addEventListener("pointerdown", (e) => { const r = ta.getBoundingClientRect(); drag = e.clientY > r.bottom - 16 && e.clientX > r.right - 16; });
    new ResizeObserver(() => {
      if (!drag) return;
      node.properties.pm_slot_h = Array.isArray(node.properties.pm_slot_h) ? node.properties.pm_slot_h : [];
      node.properties.pm_slot_h[i] = Math.round(ta.offsetHeight);
      fitNode(node);
    }).observe(ta);
    window.addEventListener("pointerup", () => { setTimeout(() => { drag = false; }, 300); });
    attachAutocomplete(ta, node, s.cat);
    wrap.append(head, ta);
    box.append(wrap);
  });
  updateBar(node);
}

function swapH(node, a, b) {
  try {
    const h = node.properties.pm_slot_h;
    if (Array.isArray(h)) { const t = h[a]; h[a] = h[b]; h[b] = t; }
  } catch (e) {}
}

function nodeSlots(node) {
  try {
    const sj = w(node, "slots_json");
    const parsed = sj ? parseSlotsJson(sj.value) : null;
    if (parsed) return parsed;
  } catch (e) {}
  return null;
}

function w(node, name) { return (node.widgets || []).find((x) => x.name === name); }
function setW(node, name, v) {
  const x = w(node, name); if (!x) return;
  x.value = v;
  try { if (x.inputEl) x.inputEl.value = v; } catch (e) {}
  try { x.callback && x.callback(v); } catch (e) {}
}
function collect(node) {
  const d = {};
  for (const n of SECTIONS.concat(OPTS)) { const x = w(node, n); if (x) d[n] = x.value; }
  try { if (node.__pmSlotsActive) { syncSlots(node); const sj = w(node, "slots_json"); if (sj) d.slots_json = sj.value; } } catch (e) {}
  return d;
}

function scanTextareas(node) {
  try {
    for (const x of node.widgets || []) {
      const e2 = x.inputEl || x.element;
      if (x.__pmHidden || x.name === "slots_json") continue;
      if (e2 && e2.tagName === "TEXTAREA" && x.name !== "preview") attachAutocomplete(e2, node, x.name);
    }
  } catch (e) {}
}

app.registerExtension({
  name: "PromptMachine.UI",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "PromptMachine") return;
    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const r = onCreated ? onCreated.apply(this, arguments) : undefined;
      const node = this;
      try {
        let preview = null;
        try {
          const ComfyWidgets = window.comfyAPI?.widgets?.ComfyWidgets;
          if (ComfyWidgets) preview = ComfyWidgets.STRING(node, "preview", ["STRING", { multiline: true }], app).widget;
        } catch (e) {}
        if (preview) {
          preview.serialize = false;
          if (preview.options) preview.options.serialize = false;
          try { preview.inputEl.readOnly = true; preview.inputEl.style.opacity = 0.75; } catch (e) {}
        }
        const show = (t) => { if (preview) { preview.value = t; try { preview.inputEl.value = t; } catch (e) {} } else alert(t); };
        node.__pmShow = show;

        node.addWidget("button", "Preview", null, async () => {
          try {
            const res = await fetchApi("/promptmachine/preview", { method: "POST",
              headers: { "Content-Type": "application/json" }, body: JSON.stringify(collect(node)) });
            const j = await res.json();
            show("POSITIVE:\n" + j.positive + "\n\nNEGATIVE:\n" + j.negative);
          } catch (e) { show("Preview error: " + e); }
        }, { serialize: false });

        node.addWidget("button", "Save preset", null, async () => {
          try {
            const name = prompt("Preset name:"); if (!name) return;
            await fetchApi("/promptmachine/presets", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name, data: (() => { const d = collect(node); if (node.__pmSlotsActive && node.__pmSlots) d.slots = node.__pmSlots.map((s) => ({ cat: s.cat, text: s.text })); return d; })() }) });
            await refresh();
          } catch (e) { console.warn(e); }
        }, { serialize: false });

        const combo = node.addWidget("combo", "preset", "(none)", () => {}, { values: ["(none)"], serialize: false });
        if (combo) combo.serialize = false;
        const refresh = async () => {
          try {
            const l = await (await fetchApi("/promptmachine/presets")).json();
            combo.options.values = ["(none)"].concat(l);
          } catch (e) {}
        };
        node.addWidget("button", "Load preset", null, async () => {
          try {
            await refresh();
            const name = combo.value; if (!name || name === "(none)") return;
            const d = await (await fetchApi("/promptmachine/presets/" + encodeURIComponent(name))).json();
            for (const k of Object.keys(d || {})) { if (k === "slots") continue; setW(node, k, d[k]); }
            try {
              const sj = w(node, "slots_json");
              if (sj && d && Array.isArray(d.slots)) sj.value = JSON.stringify({ v: 1, slots: d.slots });
              else if (sj && d && !("slots_json" in d)) sj.value = "";
              reloadSlots(node);
            } catch (er) {}
            node.setDirtyCanvas && node.setDirtyCanvas(true, true);
          } catch (e) { console.warn(e); }
        }, { serialize: false });
        refresh();
        try { setupSlots(node); } catch (e) { console.error("[PromptMachine] slots", e); }
        scanTextareas(node);
        setTimeout(() => scanTextareas(node), 500);
        setTimeout(() => scanTextareas(node), 2000);
      } catch (e) { console.warn("[PromptMachine] init", e); }
      return r;
    };
    const onExec = nodeType.prototype.onExecuted;
    nodeType.prototype.onExecuted = function (msg) {
      try { onExec && onExec.apply(this, arguments); } catch (e) {}
      try { if (msg && msg.text && this.__pmShow) this.__pmShow(String(msg.text[0])); } catch (e) {}
    };
  },
  nodeCreated(node) {
    try { if (node.comfyClass === "PromptMachine") setTimeout(() => scanTextareas(node), 100); } catch (e) {}
  },
});

// Fallback: attach to any textarea focused inside a PromptMachine DOM widget
try {
  document.addEventListener("focusin", (e) => {
    try {
      const t = e.target;
      if (!t || t.tagName !== "TEXTAREA" || t.__pmAC) return;
      const g = app.graph; if (!g) return;
      for (const n of g._nodes || g.nodes || []) {
        if (n.comfyClass !== "PromptMachine") continue;
        for (const x of n.widgets || []) if ((x.inputEl || x.element) === t && x.name !== "preview" && !x.__pmHidden) { attachAutocomplete(t, n, x.name); openPanel(n, t, x.name); return; }
      }
    } catch (err) {}
  });
} catch (e) {}
