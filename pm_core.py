"""Prompt processing core (no ComfyUI dependencies)."""
import os, re, json, random, csv

BASE = os.path.dirname(os.path.abspath(__file__))
WILDCARD_DIRS = [os.path.join(BASE, "wildcards"),
                 os.path.abspath(os.path.join(BASE, "..", "..", "wildcards"))]
PRESETS_DIR = os.path.join(BASE, "presets")
STYLES_FILE = os.path.join(PRESETS_DIR, "styles.json")
USER_PRESETS_FILE = os.path.join(PRESETS_DIR, "user_presets.json")
TAGS_FILE = os.path.join(BASE, "data", "danbooru.csv")
SECTIONS = ["quality", "character", "outfit", "pose", "environment", "lighting", "extra"]
MAX_DEPTH = 10

def strip_comments(text):
    return "\n".join(l for l in (text or "").splitlines() if not l.strip().startswith("#"))

def list_wildcards():
    names = set()
    for d in WILDCARD_DIRS:
        if not os.path.isdir(d):
            continue
        for root, _, files in os.walk(d):
            for f in files:
                if f.lower().endswith(".txt"):
                    rel = os.path.relpath(os.path.join(root, f), d)[:-4]
                    names.add(rel.replace("\\", "/"))
    return sorted(names)

def _wildcard_lines(name):
    name = name.strip().replace("\\", "/")
    for d in WILDCARD_DIRS:
        p = os.path.join(d, *name.split("/")) + ".txt"
        if os.path.isfile(p):
            with open(p, "r", encoding="utf-8-sig", errors="replace") as fh:
                return [l.strip() for l in fh if l.strip() and not l.strip().startswith("#")]
    return None

WC_RE = re.compile(r"__([\w\-./\\ ]+?)__")

def _split_top(s, sep="|"):
    parts, depth, cur = [], 0, ""
    for ch in s:
        if ch == "{": depth += 1
        elif ch == "}": depth -= 1
        if ch == sep and depth == 0:
            parts.append(cur); cur = ""
        else:
            cur += ch
    parts.append(cur)
    return parts

def _choose(body, rng):
    opts, weights = [], []
    for o in _split_top(body):
        m = re.match(r"^\s*(\d+(?:\.\d+)?)::(.*)$", o, re.S)
        if m:
            weights.append(float(m.group(1))); opts.append(m.group(2))
        else:
            weights.append(1.0); opts.append(o)
    if sum(weights) <= 0:
        weights = [1.0] * len(opts)
    return rng.choices(opts, weights=weights, k=1)[0].strip()

def _expand_braces(text, rng):
    # innermost-first is wrong for weights; process outermost pairs left to right
    out, i = "", 0
    while i < len(text):
        if text[i] == "{":
            depth, j = 0, i
            while j < len(text):
                if text[j] == "{": depth += 1
                elif text[j] == "}":
                    depth -= 1
                    if depth == 0: break
                j += 1
            if j >= len(text):  # unbalanced
                out += text[i:]; break
            out += _choose(text[i + 1:j], rng)
            i = j + 1
        else:
            out += text[i]; i += 1
    return out

def resolve(text, rng, depth=0):
    text = strip_comments(text)
    for _ in range(MAX_DEPTH):
        changed = False
        def wc(m):
            nonlocal changed
            lines = _wildcard_lines(m.group(1))
            if lines is None:
                return m.group(0)
            changed = True
            return rng.choice(lines) if lines else ""
        new = WC_RE.sub(wc, text)
        if "{" in new and "}" in new:
            new2 = _expand_braces(new, rng)
            if new2 != new: changed = True
            new = new2
        text = new
        if not changed:
            break
    return text

def _tag_key(tag):
    t = tag.strip().lower()
    m = re.match(r"^[\(\[]+(.*?)(?::[\d.]+)?[\)\]]+$", t)
    if m: t = m.group(1)
    return re.sub(r"[\s_]+", " ", t).strip()

def split_tags(text):
    parts, depth, cur = [], 0, ""
    for ch in text.replace("\n", ","):
        if ch in "([": depth += 1
        elif ch in ")]": depth = max(0, depth - 1)
        if ch == "," and depth == 0:
            parts.append(cur); cur = ""
        else:
            cur += ch
    parts.append(cur)
    return parts

def clean(text, delimiter=", ", dedupe=True, clean_ws=True):
    tags = split_tags(text)
    if clean_ws:
        tags = [re.sub(r"\s+", " ", t).strip() for t in tags]
    tags = [t for t in tags if t.strip()]
    if dedupe:
        seen, out = set(), []
        for t in tags:
            k = _tag_key(t)
            if k in seen: continue
            seen.add(k); out.append(t)
        tags = out
    return delimiter.join(t.strip() if clean_ws else t for t in tags)

def load_styles():
    try:
        with open(STYLES_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}

def style_names():
    return ["none"] + [k for k in load_styles().keys() if k != "none"]

def apply_style(name, pos, neg):
    st = load_styles().get(name)
    if not st:
        return pos, neg
    p = st.get("positive", "{prompt}")
    p = p.replace("{prompt}", pos) if "{prompt}" in p else (p + ", " + pos)
    n = st.get("negative", "")
    n = n.replace("{prompt}", neg) if "{prompt}" in n else ", ".join(x for x in (neg, n) if x)
    return p, n

def build(sections, negative="", prefix="", suffix="", delimiter=", ", seed=0,
          dedupe=True, clean_whitespace=True, style="none"):
    rng = random.Random(int(seed))
    parts = [prefix or ""] + [sections.get(k, "") or "" for k in SECTIONS] + [suffix or ""]
    resolved = [resolve(p, rng) for p in parts]
    pos = delimiter.join(x for x in (clean(r, delimiter, False, clean_whitespace) for r in resolved) if x)
    neg = resolve(negative or "", rng)
    if style and style != "none":
        pos, neg = apply_style(style, pos, neg)
    return clean(pos, delimiter, dedupe, clean_whitespace), clean(neg, delimiter, dedupe, clean_whitespace)

# ---------- user presets ----------
def load_user_presets():
    try:
        with open(USER_PRESETS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}

def save_user_preset(name, data):
    p = load_user_presets(); p[name] = data
    with open(USER_PRESETS_FILE, "w", encoding="utf-8") as f:
        json.dump(p, f, ensure_ascii=False, indent=2)

# ---------- autocomplete ----------
_TAGS = None
def load_tags():
    global _TAGS
    if _TAGS is None:
        _TAGS = []
        try:
            with open(TAGS_FILE, "r", encoding="utf-8", errors="replace") as f:
                for row in csv.reader(f):
                    if not row: continue
                    try: cnt = int(row[2]) if len(row) > 2 and row[2] else 0
                    except ValueError: cnt = 0
                    _TAGS.append((row[0], cnt, row[3] if len(row) > 3 else ""))
            _TAGS.sort(key=lambda t: -t[1])
        except Exception as e:
            print("[PromptMachine] tag list not loaded:", e)
    return _TAGS

def autocomplete(q, limit=15):
    q = (q or "").strip().lower()
    if not q: return []
    if q.startswith("__"):
        k = q.strip("_")
        return [{"tag": "__%s__" % w, "count": 0, "wildcard": True}
                for w in list_wildcards() if k in w.lower()][:limit]
    qq = q.replace(" ", "_")
    pre, con = [], []
    for tag, cnt, al in load_tags():
        tl = tag.lower()
        if tl.startswith(qq): pre.append((tag, cnt))
        elif qq in tl or (al and qq in al.lower()): con.append((tag, cnt))
        if len(pre) >= limit: break
    res = (pre + con)[:limit]
    return [{"tag": t, "count": c} for t, c in res]

# ---------- per-section snippets ----------
SNIPPETS_FILE = os.path.join(PRESETS_DIR, "snippets.json")
SNIPPET_SECTIONS = SECTIONS + ["negative", "style", "face", "camera"]

def _norm_section(s):
    s = (s or "").strip().lower()
    if s not in SNIPPET_SECTIONS:
        raise ValueError("unknown section: %s" % s)
    return s

def load_snippets():
    try:
        with open(SNIPPETS_FILE, "r", encoding="utf-8") as f:
            d = json.load(f)
            return d if isinstance(d, dict) else {}
    except Exception:
        return {}

def _write_snippets(d):
    tmp = SNIPPETS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
    os.replace(tmp, SNIPPETS_FILE)

def get_snippets(section=None):
    d = load_snippets()
    if not section:
        return d
    return d.get(_norm_section(section), {})

def save_snippet(section, name, text):
    section = _norm_section(section); name = (name or "").strip()
    if not name:
        raise ValueError("name required")
    d = load_snippets(); d.setdefault(section, {})[name] = text or ""
    _write_snippets(d)

def delete_snippet(section, name):
    section = _norm_section(section)
    d = load_snippets()
    ok = d.get(section, {}).pop(name, None) is not None
    if ok:
        _write_snippets(d)
        try:
            forget_preview(section, name)
        except Exception:
            pass
    return ok

# ---------- snippet previews (last generated image per snippet) ----------
import time, shutil, hashlib, threading

PREVIEWS_FILE = os.path.join(PRESETS_DIR, "snippet_previews.json")
THUMBS_DIR = os.path.join(PRESETS_DIR, "snippet_thumbs")
_PREV_LOCK = threading.RLock()
_RUNS = {}          # prompt_id -> [ {section: text, ...}, ... ]  (PromptMachine nodes of that prompt)
_RUNS_ORDER = []
MIN_CONTAIN_LEN = 4

def norm_text(t):
    """Normalize prompt text for comparison: newlines act as separators, collapse whitespace,
    normalize comma spacing, drop trailing commas/spaces."""
    t = re.sub(r"\s*\n\s*", ", ", str(t or "").replace("\r", "\n"))
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"\s*,(?:\s*,)*\s*", ", ", t)
    return t.strip(" ,").strip()

def snippet_in_field(snippet, field):
    s, f = norm_text(snippet), norm_text(field)
    if not s or not f:
        return False
    if s == f:
        return True
    if len(s) < MIN_CONTAIN_LEN:
        return False
    # contained as a whole chunk: boundaries must be commas or string ends
    i = f.find(s)
    while i >= 0:
        before = f[:i].rstrip()
        before = before[-1] if before else ","
        after = f[i + len(s):].lstrip()
        after = after[0] if after else ","
        if before == "," and after == ",":
            return True
        i = f.find(s, i + 1)
    return False

def match_snippets(nodes, snippets=None):
    """nodes: list of {section: field_text}. Returns sorted list of [section, name] of matching snippets."""
    snips = load_snippets() if snippets is None else snippets
    found = set()
    for fields in nodes or []:
        if not isinstance(fields, dict):
            continue
        if isinstance(fields.get("slots"), list):
            pairs = []
            for it in fields["slots"]:
                if isinstance(it, (list, tuple)) and len(it) >= 2:
                    pairs.append((it[0], it[1]))
                elif isinstance(it, dict):
                    pairs.append((it.get("cat"), it.get("text")))
        else:
            pairs = list(fields.items())
        for section, text in pairs:
            sec = str(section or "").strip().lower()
            group = snips.get(sec)
            if not isinstance(group, dict) or not isinstance(text, str):
                continue
            for name, st in group.items():
                if isinstance(st, str) and snippet_in_field(st, text):
                    found.add((sec, name))
    return [list(x) for x in sorted(found)]

def fields_from_prompt(prompt):
    """Extract section texts of every PromptMachine node in an API-format prompt."""
    out = []
    if not isinstance(prompt, dict):
        return out
    for nid, nd in prompt.items():
        if not isinstance(nd, dict) or nd.get("class_type") != "PromptMachine":
            continue
        ins = nd.get("inputs") or {}
        slots = parse_slots(ins.get("slots_json"))
        if slots:
            out.append(slot_fields(slots))
            continue
        d = {}
        for s in SECTIONS + ["negative"]:
            v = ins.get(s)
            if isinstance(v, str):
                d[s] = v
        out.append(d)
    return out

def remember_run(prompt_id, nodes):
    if not prompt_id or not nodes:
        return
    with _PREV_LOCK:
        if prompt_id not in _RUNS:
            _RUNS_ORDER.append(prompt_id)
        _RUNS[prompt_id] = nodes
        while len(_RUNS_ORDER) > 50:
            _RUNS.pop(_RUNS_ORDER.pop(0), None)

def load_previews():
    try:
        with open(PREVIEWS_FILE, "r", encoding="utf-8") as f:
            d = json.load(f)
            return d if isinstance(d, dict) else {}
    except Exception:
        return {}

def _write_previews(d):
    tmp = PREVIEWS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
    os.replace(tmp, PREVIEWS_FILE)

def _clean_image(image):
    if not isinstance(image, dict):
        return None
    fn = str(image.get("filename") or "")
    if not fn or "/" in fn or "\\" in fn or fn in (".", ".."):
        return None
    sub = str(image.get("subfolder") or "").replace("\\", "/").strip("/")
    if ".." in sub.split("/"):
        return None
    typ = str(image.get("type") or "output")
    if typ not in ("output", "temp", "input"):
        return None
    return {"filename": fn, "subfolder": sub, "type": typ}

def _image_path(img):
    try:
        import folder_paths
        base = {"output": folder_paths.get_output_directory,
                "temp": folder_paths.get_temp_directory,
                "input": folder_paths.get_input_directory}[img["type"]]()
    except Exception:
        return None
    parts = [p for p in img["subfolder"].split("/") if p and p != "."]
    p = os.path.join(base, *parts, img["filename"])
    return p if os.path.isfile(p) else None

def _thumb_name(section, name):
    return hashlib.sha1((section + "\0" + name).encode("utf-8")).hexdigest()[:20]

def _make_thumb(section, name, img):
    """Copy (downscaled if Pillow is available) the image so the preview survives output cleanup."""
    src = _image_path(img)
    if not src:
        return None
    try:
        os.makedirs(THUMBS_DIR, exist_ok=True)
    except Exception:
        return None
    stem = _thumb_name(section, name)
    try:
        from PIL import Image
        dst = os.path.join(THUMBS_DIR, stem + ".webp")
        with Image.open(src) as im:
            im.seek(0) if getattr(im, "is_animated", False) else None
            im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
            im.thumbnail((512, 512))
            tmp = dst + ".tmp"
            im.save(tmp, "WEBP", quality=85)
            os.replace(tmp, dst)
        _drop_other_thumbs(stem, keep=stem + ".webp")
        return stem + ".webp"
    except Exception:
        pass
    try:
        ext = os.path.splitext(src)[1].lower() or ".png"
        dst = os.path.join(THUMBS_DIR, stem + ext)
        shutil.copy2(src, dst + ".tmp")
        os.replace(dst + ".tmp", dst)
        _drop_other_thumbs(stem, keep=stem + ext)
        return stem + ext
    except Exception:
        return None

def _drop_other_thumbs(stem, keep=None):
    try:
        for f in os.listdir(THUMBS_DIR):
            if f.startswith(stem + ".") and f != keep and not f.endswith(".tmp"):
                try: os.remove(os.path.join(THUMBS_DIR, f))
                except Exception: pass
    except Exception:
        pass

def _store_preview(d, section, name, img, prompt_id):
    old = d.get(section, {}).get(name)
    if old and prompt_id and old.get("prompt_id") == prompt_id \
            and old.get("type") == "output" and img["type"] != "output":
        return False  # keep the final saved image of this run over a later temp preview
    entry = dict(img)
    entry["prompt_id"] = prompt_id or ""
    entry["updated"] = int(time.time() * 1000)
    th = _make_thumb(section, name, img)
    if th:
        entry["thumb"] = th
    d.setdefault(section, {})[name] = entry
    return True

def record_previews(image, prompt_id=None, nodes=None):
    """Match snippets against the PromptMachine fields of a finished run and store the image for them."""
    img = _clean_image(image)
    if not img:
        raise ValueError("invalid image")
    with _PREV_LOCK:
        fields = _RUNS.get(prompt_id) if prompt_id else None
        source = "server"
        if fields is None:
            fields = nodes if isinstance(nodes, list) else None
            source = "client"
        if not fields:
            return {"ok": True, "matched": [], "source": source}
        matched = match_snippets(fields)
        if matched:
            d = load_previews()
            changed = False
            for sec, name in matched:
                changed = _store_preview(d, sec, name, img, prompt_id) or changed
            if changed:
                _write_previews(d)
        return {"ok": True, "matched": matched, "source": source}

def attach_preview(section, name, image):
    section = _norm_section(section); name = (name or "").strip()
    img = _clean_image(image)
    if not name or not img:
        raise ValueError("name and image required")
    with _PREV_LOCK:
        d = load_previews()
        _store_preview(d, section, name, img, None)
        _write_previews(d)
    return True

def forget_preview(section, name):
    try:
        section = _norm_section(section)
    except ValueError:
        return
    with _PREV_LOCK:
        d = load_previews()
        old = d.get(section, {}).pop(name, None)
        if old is not None:
            _write_previews(d)
            if old.get("thumb"):
                try: os.remove(os.path.join(THUMBS_DIR, os.path.basename(old["thumb"])))
                except Exception: pass

def get_previews():
    """Stored previews, with 'thumb_ok' telling whether the cached copy still exists."""
    d = load_previews()
    out = {}
    for sec, group in d.items():
        if not isinstance(group, dict):
            continue
        for name, e in group.items():
            if not isinstance(e, dict):
                continue
            e2 = dict(e)
            e2["thumb_ok"] = bool(e.get("thumb")) and os.path.isfile(os.path.join(THUMBS_DIR, os.path.basename(e["thumb"])))
            out.setdefault(sec, {})[name] = e2
    return out

def thumb_path(section, name):
    section = _norm_section(section)
    e = load_previews().get(section, {}).get(name)
    if not isinstance(e, dict) or not e.get("thumb"):
        return None
    p = os.path.join(THUMBS_DIR, os.path.basename(e["thumb"]))
    return p if os.path.isfile(p) else None

# ---------- dynamic category slots ----------
# dropdown order; "face" after pose, "camera" before extra, "negative" last
SLOT_CATEGORIES = ["quality", "character", "outfit", "pose", "face", "environment", "lighting", "camera", "extra", "negative"]
MIN_SLOTS, MAX_SLOTS = 1, 20

def parse_slots(slots_json):
    """Parse the slots layout. Returns a list of {'cat','text'} or None (= legacy fixed fields).
    Accepts a JSON string (or list/dict), either [{"cat":..,"text":..}, ...] or {"slots": [...]},
    or pairs [cat, text]. Invalid / empty -> None."""
    if slots_json is None:
        return None
    data = slots_json
    if not isinstance(data, (list, dict)):
        s = str(slots_json).strip()
        if not s:
            return None
        try:
            data = json.loads(s)
        except Exception:
            return None
    if isinstance(data, dict):
        data = data.get("slots")
    if not isinstance(data, list) or not data:
        return None
    out = []
    for item in data[:MAX_SLOTS]:
        if isinstance(item, dict):
            cat = str(item.get("cat", item.get("category", "extra")) or "extra").strip().lower()
            text = item.get("text", "")
        elif isinstance(item, (list, tuple)) and len(item) >= 2:
            cat, text = str(item[0] or "extra").strip().lower(), item[1]
        else:
            continue
        if cat not in SLOT_CATEGORIES:
            cat = "extra"
        if isinstance(text, list):  # linked input value, cannot resolve here
            text = ""
        out.append({"cat": cat, "text": "" if text is None else str(text)})
    return out or None

def legacy_slots(sections, negative=""):
    return [{"cat": k, "text": sections.get(k, "") or ""} for k in SECTIONS] + [{"cat": "negative", "text": negative or ""}]

def build_slots(slots, prefix="", suffix="", delimiter=", ", seed=0,
                dedupe=True, clean_whitespace=True, style="none"):
    """Slots with category 'negative' go to the negative output (in slot order); all other slots
    join the positive in slot order, top to bottom. Same resolve/clean/style pipeline as build()."""
    rng = random.Random(int(seed))
    pos_slots = [s["text"] or "" for s in slots if s["cat"] != "negative"]
    neg_slots = [s["text"] or "" for s in slots if s["cat"] == "negative"]
    parts = [prefix or ""] + pos_slots + [suffix or ""]
    resolved = [resolve(p, rng) for p in parts]
    pos = delimiter.join(x for x in (clean(r, delimiter, False, clean_whitespace) for r in resolved) if x)
    if len(neg_slots) <= 1:
        neg = resolve(neg_slots[0] if neg_slots else "", rng)
    else:
        neg = delimiter.join(x for x in (resolve(p, rng) for p in neg_slots) if x and x.strip())
    if style and style != "none":
        pos, neg = apply_style(style, pos, neg)
    return clean(pos, delimiter, dedupe, clean_whitespace), clean(neg, delimiter, dedupe, clean_whitespace)

def slot_fields(slots):
    """Representation of slots for snippet matching: {'slots': [[cat, text], ...]}."""
    return {"slots": [[s["cat"], s["text"]] for s in slots]}
