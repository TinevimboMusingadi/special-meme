"""Fast project index: files, AST symbols, docstrings, imports, test map, BM25 search, trick-scout markers."""
import ast
import math
import os
import re
import time
from collections import Counter
from pathlib import Path

from .guards import SKIP_DIRS, is_forbidden, is_protected

MAX_BYTES = 1_000_000
LANGS = {".py": "python", ".js": "javascript", ".ts": "typescript", ".tsx": "typescript", ".jsx": "javascript",
         ".md": "markdown", ".json": "json", ".csv": "csv", ".txt": "text", ".toml": "toml", ".cfg": "ini",
         ".ini": "ini", ".yml": "yaml", ".yaml": "yaml", ".html": "html", ".css": "css", ".go": "go",
         ".rs": "rust", ".java": "java", ".rb": "ruby", ".sh": "shell", ".c": "c", ".h": "c", ".cpp": "cpp"}
TOKEN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+")
GENERIC_SYM = re.compile(r"^\s*(?:export\s+)?(?:async\s+)?(?:function|class|def|func|fn|const|let|var|type|interface)\s+([A-Za-z_]\w*)", re.M)

# docstring phrase -> code pattern that contradicts it
SPEC_RULES = [
    (r"half[ -]up", r"ROUND_(DOWN|FLOOR|CEILING|HALF_EVEN|HALF_DOWN|UP)\b", "docstring says half up but code uses another rounding mode"),
    (r"\bbom\b|excel", r"['\"]utf-?8['\"]", "docstring mentions BOM/Excel but code uses plain utf-8 (not utf-8-sig)"),
    (r"utc\s*\+\s*2", r"hours\s*=\s*(?!2\b)\d+", "docstring says UTC+2 but code uses another hour offset"),
    (r"keep the first", r"\[-1\]", "docstring says keep the first but code indexes the last"),
    (r"upper", r"\.lower\(\)", "docstring mentions upper case but code lower-cases"),
]


def split_terms(text):
    out = []
    for tok in TOKEN.findall(text):
        low = tok.lower()
        out.append(low)
        parts = [p for p in re.split(r"_|(?<=[a-z])(?=[A-Z])", tok) if p]
        if len(parts) > 1:
            out.extend(p.lower() for p in parts)
    return out


def _walk(root):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.endswith(".egg-info"))
        for fn in sorted(filenames):
            if fn.endswith((".pyc", ".pyo")):
                continue
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, root).replace("\\", "/")
            if is_forbidden(rel):
                continue
            try:
                size = os.path.getsize(full)
            except OSError:
                continue
            if size > MAX_BYTES:
                continue
            yield full, rel, size


def _py_info(rel, text, markers):
    info = {"symbols": [], "imports": [], "docstring": "", "constants": []}
    try:
        tree = ast.parse(text)
    except SyntaxError as e:
        markers.append({"file": rel, "line": e.lineno or 1, "why": "syntax error: %s" % e.msg})
        return info
    info["docstring"] = ast.get_docstring(tree) or ""
    lines = text.splitlines()
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            info["symbols"].append({"name": node.name, "kind": "class" if isinstance(node, ast.ClassDef) else "function",
                                    "line": node.lineno, "end": getattr(node, "end_lineno", node.lineno),
                                    "doc": (ast.get_docstring(node) or "")[:300]})
            if not isinstance(node, ast.ClassDef):
                params = {a.arg for a in node.args.args + node.args.kwonlyargs}
                for st in node.body[-1:]:
                    if isinstance(st, ast.Return) and isinstance(st.value, ast.Name) and st.value.id in params:
                        markers.append({"file": rel, "line": st.lineno,
                                        "why": "%s() returns its parameter '%s' unchanged" % (node.name, st.value.id)})
        elif isinstance(node, ast.Import):
            info["imports"].extend({"module": a.name, "names": []} for a in node.names)
        elif isinstance(node, ast.ImportFrom):
            info["imports"].append({"module": ("." * node.level) + (node.module or ""), "names": [a.name for a in node.names]})
            ln = lines[node.lineno - 1] if node.lineno - 1 < len(lines) else ""
            if "noqa" in ln:
                markers.append({"file": rel, "line": node.lineno, "why": "'# noqa' on an import: an unused import may hide a recent change"})
    for node in tree.body:
        if isinstance(node, ast.Assign) and all(isinstance(t, ast.Name) for t in node.targets):
            try:
                val = ast.literal_eval(node.value)
                info["constants"].append({"name": node.targets[0].id, "line": node.lineno, "value": repr(val)[:80]})
            except Exception:
                pass
    for i, ln in enumerate(lines, 1):
        s = ln.strip()
        if re.search(r"\b(hours|days|minutes|seconds)\s*=\s*0\b", s):
            markers.append({"file": rel, "line": i, "why": "suspicious zero offset literal: %s" % s[:80]})
    doc_all = (info["docstring"] + " " + " ".join(s["doc"] for s in info["symbols"])).lower()
    for spec, code, why in SPEC_RULES:
        if re.search(spec, doc_all):
            for i, ln in enumerate(lines, 1):
                st = ln.strip()
                if st.startswith("#") or '"""' in ln or st.startswith(("from ", "import ")):
                    continue
                if re.search(code, ln):
                    markers.append({"file": rel, "line": i, "why": why})
    return info


def _module_name(rel):
    if not rel.endswith(".py"):
        return None
    mod = rel[:-3].replace("/", ".")
    if mod.endswith(".__init__"):
        mod = mod[: -len(".__init__")]
    return mod


def build_index(root):
    t0 = time.perf_counter()
    root = str(Path(root).resolve())
    files, markers, py = [], [], {}
    docs = {}
    for full, rel, size in _walk(root):
        ext = os.path.splitext(rel)[1].lower()
        lang = LANGS.get(ext, "other")
        prot = is_protected(rel)
        entry = {"path": rel, "lines": 0, "is_test": prot and not rel.lower().endswith(".md"),
                 "protected": prot, "lang": lang, "size": size}
        files.append(entry)
        if lang == "other" and size > 200_000:
            continue
        try:
            with open(full, "r", encoding="utf-8", errors="replace") as f:
                text = f.read()
        except OSError:
            continue
        entry["lines"] = text.count("\n") + (0 if text.endswith("\n") or not text else 1)
        if lang == "python":
            info = _py_info(rel, text, markers if not prot else [])
            py[rel] = info
            docs[rel] = text
        elif lang not in ("csv", "json") or size < 50_000:
            entry["symbols"] = [{"name": m.group(1), "line": text.count("\n", 0, m.start()) + 1}
                                for m in GENERIC_SYM.finditer(text)][:200]
            docs[rel] = text
    modmap = {}
    for r in py:
        m = _module_name(r)
        if m:
            modmap[m] = r
            # also allow imports relative to a src/ style root (e.g. project/pkg/x.py imported as pkg.x)
            parts = m.split(".")
            for i in range(1, len(parts)):
                modmap.setdefault(".".join(parts[i:]), r)
    test_map = {}
    for rel, info in py.items():
        if not is_protected(rel):
            continue
        targets = []
        for imp in info["imports"]:
            m = imp["module"].lstrip(".")
            src = modmap.get(m)
            if src and not is_protected(src):
                targets.append({"file": src, "module": m, "names": imp["names"]})
            for n in imp["names"]:
                sub = modmap.get(m + "." + n if m else n)
                if sub and not is_protected(sub):
                    targets.append({"file": sub, "module": m + "." + n, "names": []})
        test_map[rel] = targets
    tf = {rel: Counter(split_terms(t)) for rel, t in docs.items()}
    df = Counter()
    for c in tf.values():
        df.update(c.keys())
    avgdl = (sum(sum(c.values()) for c in tf.values()) / max(1, len(tf))) or 1
    idx = {"root": root, "files": files, "py": py, "test_map": test_map, "markers": markers,
           "tf": tf, "df": df, "avgdl": avgdl, "N": len(tf), "modmap": modmap,
           "tree": build_tree(files)}
    idx["index_ms"] = round((time.perf_counter() - t0) * 1000, 1)
    return idx


def build_tree(files):
    root = {"name": "", "path": "", "type": "dir", "children": {}}
    for f in files:
        node = root
        parts = f["path"].split("/")
        for i, part in enumerate(parts[:-1]):
            node = node["children"].setdefault(part, {"name": part, "path": "/".join(parts[: i + 1]), "type": "dir", "children": {}})
        node["children"][parts[-1]] = {"name": parts[-1], "path": f["path"], "type": "file",
                                      "protected": f["protected"], "is_test": f["is_test"], "lang": f["lang"]}

    def conv(n):
        if n["type"] == "file":
            return n
        kids = sorted(n["children"].values(), key=lambda k: (k["type"] != "dir", k["name"].lower()))
        return {"name": n["name"], "path": n["path"], "type": "dir", "children": [conv(k) for k in kids]}
    return conv(root)["children"]


def search(idx, query, k=8):
    q = split_terms(query)
    scores = Counter()
    for rel, c in idx["tf"].items():
        dl = sum(c.values()) or 1
        s = 0.0
        for t in set(q):
            if t in c:
                n = idx["df"][t]
                idf = math.log(1 + (idx["N"] - n + 0.5) / (n + 0.5))
                f = c[t]
                s += idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * dl / idx["avgdl"]))
        if s > 0:
            scores[rel] = s
    return [{"file": r, "score": round(s, 2)} for r, s in scores.most_common(k)]


def public_summary(idx):
    """JSON-safe view for the API."""
    return {"root": idx["root"],
            "files": [{k: f[k] for k in ("path", "lines", "is_test", "protected", "lang")} for f in idx["files"]],
            "tree": idx["tree"], "index_ms": idx["index_ms"], "markers": idx["markers"],
            "test_map": idx["test_map"]}


def outline(idx, max_files=40):
    """Compact text outline of source modules for prompts."""
    out = []
    for rel, info in list(idx["py"].items())[: max_files * 2]:
        if is_protected(rel):
            continue
        doc = info["docstring"].strip().replace("\n", " ")[:200]
        syms = ", ".join("%s@%d" % (s["name"], s["line"]) for s in info["symbols"][:20])
        out.append("- %s: %s%s" % (rel, ("\"%s\" " % doc) if doc else "", "[" + syms + "]" if syms else ""))
        if len(out) >= max_files:
            break
    return "\n".join(out)
