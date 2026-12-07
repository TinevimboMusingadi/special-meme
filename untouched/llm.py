"""LLM backends with tool calling: CAIMEX (OpenAI-compatible) and Google Gemini REST. Never logs keys."""
import json
import os
import random
import re
import threading
import time
from pathlib import Path

import httpx

from . import REPO_ROOT

_ENV_LOADED = False

# USD per 1M tokens (in, out). Estimates where not confirmed.
PRICES = {
    "deepseek-v4-1-flash-1017": (0.42, 0.84),
    "deepseek-v4-flash": (0.27, 1.10),
    "glm-5.3-flash": (0.20, 0.80),
    "gemini-4-neon": (3.0, 15.0),
    "gemini-3.1-flash-lite": (0.10, 0.40),
    "gemini-3.5-flash-lite": (0.10, 0.40),
    "gemini-3.5-flash": (0.30, 2.50),
    "gemini-3.8-flash": (0.375, 1.875),
}


def load_env():
    global _ENV_LOADED
    if _ENV_LOADED:
        return
    _ENV_LOADED = True
    for p in (REPO_ROOT.parent / ".env", REPO_ROOT / ".env"):
        try:
            for line in p.read_text(encoding="utf-8").splitlines():
                m = re.match(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$", line)
                if m and not line.strip().startswith("#"):
                    k, v = m.group(1), m.group(2).strip()
                    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
                        v = v[1:-1]
                    if v and not os.environ.get(k):
                        os.environ[k] = v
        except OSError:
            pass


def caimex_ok():
    load_env()
    return bool(os.environ.get("CAIMEX_BASE_URL") and os.environ.get("CAIMEX_API_KEY"))


def gemini_ok():
    load_env()
    return bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))


def resolve_models(worker=None, strong=None, reviewer=None):
    """Returns dict worker/strong/orchestrator/reviewer/note.

    Small-model-first routing: the orchestrator's PLAN, the Scout and the first Fixer all run on the worker.
    The strong model is only used for escalation (2 failed gates, or a hard bug) and for review.
    `worker`/`strong`/`reviewer` override the env defaults for one run (see normalise_model)."""
    load_env()
    worker = worker or os.environ.get("UNTOUCHED_WORKER", "caimex:deepseek-v4-1-flash-1017")
    strong = strong or os.environ.get("UNTOUCHED_STRONG", "caimex:gemini-4-neon")
    reviewer = reviewer or os.environ.get("UNTOUCHED_REVIEWER", "")
    note = ""
    if not caimex_ok():
        if worker.startswith("caimex:"):
            worker = "gemini:gemini-3.1-flash-lite"
        if strong.startswith("caimex:"):
            strong = "gemini:gemini-3.5-flash"
        if reviewer.startswith("caimex:"):
            reviewer = ""
        note = "CAIMEX_BASE_URL not set: falling back to Gemini direct"
    return {"worker": worker, "strong": strong, "orchestrator": worker, "reviewer": reviewer or strong, "note": note}


# Chat models measured (or known) to handle tool calling well. The live /v1/models list is intersected with these.
KNOWN_WORKER = ["deepseek-v4-1-flash-1017", "deepseek-v4-flash", "glm-5.3-flash"]
KNOWN_STRONG = ["gemini-4-neon"]
GEMINI_WORKER = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.5-flash"]
GEMINI_STRONG = ["gemini-3.5-flash", "gemini-3.8-flash"]
EXCLUDE_RX = re.compile(r"tts|transcribe|realtime|embed|rerank|omni|medgemma|qwen3\.5-122b|ollama|whisper|stt|lyria|flux|"
                        r"moderation|image|live", re.I)
_MODELS_CACHE = {"t": 0.0, "data": None}
MODELS_TTL_S = 600


def _caimex_model_ids():
    base = os.environ.get("CAIMEX_BASE_URL", "").rstrip("/")
    r = httpx.get(base + "/models", headers={"Authorization": "Bearer " + os.environ.get("CAIMEX_API_KEY", "")}, timeout=15)
    r.raise_for_status()
    data = r.json()
    items = data.get("data", []) if isinstance(data, dict) else data
    out = []
    for m in items:
        mid = m.get("id", "")
        caps = m.get("capabilities") or ["chat"]
        if mid and "chat" in caps and not EXCLUDE_RX.search(mid):
            out.append(mid)
    return out


def list_models(refresh=False):
    """{"worker": [ids], "strong": [ids], "defaults": {...}, "source": ...}; cached for MODELS_TTL_S."""
    load_env()
    now = time.time()
    if not refresh and _MODELS_CACHE["data"] and now - _MODELS_CACHE["t"] < MODELS_TTL_S:
        return _MODELS_CACHE["data"]
    worker, strong, source = [], [], []
    if caimex_ok():
        try:
            live = set(_caimex_model_ids())
            source.append("caimex /v1/models")
        except Exception as e:
            live = set(KNOWN_WORKER + KNOWN_STRONG)
            source.append("caimex (list unavailable: %s)" % _scrub(str(e))[:80])
        worker += ["caimex:" + m for m in KNOWN_WORKER if m in live]
        strong += ["caimex:" + m for m in KNOWN_STRONG if m in live]
    if gemini_ok():
        worker += ["gemini:" + m for m in GEMINI_WORKER]
        strong += ["gemini:" + m for m in GEMINI_STRONG]
        source.append("gemini direct")
    d = resolve_models()
    for k, lst in (("worker", worker), ("strong", strong)):
        if d[k] not in lst:
            lst.insert(0, d[k])
    data = {"worker": worker, "strong": strong,
            "defaults": {k: d[k] for k in ("worker", "strong", "orchestrator", "reviewer")}, "source": ", ".join(source)}
    _MODELS_CACHE.update(t=now, data=data)
    return data


def normalise_model(mid, role="worker"):
    """Validate a per-run model override. Accepts a listed id, a bare listed name, or any caimex:/gemini: id.
    Returns the prefixed id; raises ValueError otherwise."""
    if not mid:
        return None
    mid = str(mid).strip()
    if re.match(r"^(caimex|gemini):[A-Za-z0-9._/\-]+$", mid):
        return mid
    lst = list_models()
    for cand in lst["worker"] + lst["strong"]:
        if cand.split(":", 1)[1] == mid:
            return cand
    raise ValueError("unknown %s model %r: use one of /api/models or a caimex:/gemini: prefixed id" % (role, mid))


class Usage:
    def __init__(self):
        self.lock = threading.Lock()
        self.by_model = {}

    def add(self, model, tin, tout):
        name = model.split(":", 1)[-1]
        pin, pout = PRICES.get(name, (0.5, 2.0))
        with self.lock:
            u = self.by_model.setdefault(model, {"model": model, "tokens_in": 0, "tokens_out": 0, "calls": 0, "cost_usd": 0.0})
            u["tokens_in"] += tin
            u["tokens_out"] += tout
            u["calls"] += 1
            u["cost_usd"] = round(u["cost_usd"] + tin / 1e6 * pin + tout / 1e6 * pout, 6)
            return dict(u)

    def totals(self):
        t = {"tokens_in": 0, "tokens_out": 0, "calls": 0, "cost_usd": 0.0}
        for u in self.by_model.values():
            for k in t:
                t[k] += u[k]
        t["cost_usd"] = round(t["cost_usd"], 5)
        return t


class LLMError(Exception):
    pass


def _post(url, headers, body, timeout=120, tries=5):
    last = None
    for i in range(tries):
        try:
            r = httpx.post(url, headers=headers, json=body, timeout=timeout)
            if r.status_code in (429, 500, 502, 503, 504):
                last = "HTTP %d: %s" % (r.status_code, r.text[:300])
            elif r.status_code >= 400:
                raise LLMError("HTTP %d: %s" % (r.status_code, r.text[:500]))
            else:
                return r.json()
        except (httpx.TimeoutException, httpx.TransportError) as e:
            last = "%s: %s" % (type(e).__name__, e)
        time.sleep(min(20, 2 ** (i + 1)) + random.random())
    raise LLMError("gave up after %d tries: %s" % (tries, last))


def _scrub(s):
    for k in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "CAIMEX_API_KEY"):
        v = os.environ.get(k)
        if v:
            s = s.replace(v, "***")
    return s


class Session:
    """A multi-turn chat with tools. step() -> {"text", "tool_calls":[{id,name,args}]}"""

    def __init__(self, model, system, tools=None, usage=None, on_usage=None, temperature=0.2):
        load_env()
        self.model = model
        self.provider, self.name = model.split(":", 1) if ":" in model else ("gemini", model)
        self.system = system
        self.tools = tools or []
        self.usage = usage or Usage()
        self.on_usage = on_usage
        self.temperature = temperature
        self.messages = []
        self._pending_ids = {}

    # ---- message building
    def add_user(self, text):
        if self.provider == "gemini":
            self.messages.append({"role": "user", "parts": [{"text": text}]})
        else:
            self.messages.append({"role": "user", "content": text})

    def add_tool_results(self, results):
        """results: list of (call, result_text)"""
        if self.provider == "gemini":
            parts = []
            for call, text in results:
                fr = {"name": call["name"], "response": {"result": text}}
                if call.get("native_id"):
                    fr["id"] = call["native_id"]
                parts.append({"functionResponse": fr})
            self.messages.append({"role": "user", "parts": parts})
        else:
            for call, text in results:
                self.messages.append({"role": "tool", "tool_call_id": call["id"], "content": text})

    # ---- calling
    def step(self):
        try:
            if self.provider == "gemini":
                return self._gemini()
            if self.provider == "caimex":
                return self._openai()
            raise LLMError("unknown provider: %s" % self.provider)
        except LLMError as e:
            raise LLMError(_scrub(str(e)))

    def _record(self, tin, tout):
        u = self.usage.add(self.model, tin, tout)
        if self.on_usage:
            self.on_usage(u)

    def _gemini(self):
        key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        if not key:
            raise LLMError("GEMINI_API_KEY not set")
        body = {"contents": self.messages, "systemInstruction": {"parts": [{"text": self.system}]},
                "generationConfig": {"temperature": self.temperature}}
        if self.tools:
            body["tools"] = [{"functionDeclarations": [
                {"name": t["name"], "description": t["description"], "parameters": _gemini_schema(t["parameters"])}
                for t in self.tools]}]
        url = "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent" % self.name
        data = _post(url, {"x-goog-api-key": key, "Content-Type": "application/json"}, body)
        um = data.get("usageMetadata", {})
        self._record(um.get("promptTokenCount", 0), um.get("candidatesTokenCount", 0) + um.get("thoughtsTokenCount", 0))
        cands = data.get("candidates") or []
        if not cands:
            raise LLMError("no candidates: %s" % json.dumps(data)[:300])
        content = cands[0].get("content") or {"role": "model", "parts": []}
        content.setdefault("role", "model")
        if not content.get("parts"):
            content["parts"] = [{"text": "(empty)"}]
        self.messages.append(content)  # verbatim: keeps thought signatures
        text, calls = [], []
        for i, p in enumerate(content.get("parts", [])):
            if "functionCall" in p:
                fc = p["functionCall"]
                calls.append({"id": fc.get("id") or "c%d_%d" % (len(self.messages), i), "native_id": fc.get("id"),
                              "name": fc.get("name"), "args": fc.get("args") or {}})
            elif p.get("text") and not p.get("thought"):
                text.append(p["text"])
        return {"text": "\n".join(text).strip(), "tool_calls": calls, "finish": cands[0].get("finishReason")}

    def _openai(self):
        base = os.environ.get("CAIMEX_BASE_URL", "").rstrip("/")
        key = os.environ.get("CAIMEX_API_KEY", "")
        if not base or not key:
            raise LLMError("CAIMEX_BASE_URL / CAIMEX_API_KEY not set")
        msgs = [{"role": "system", "content": self.system}] + self.messages
        body = {"model": self.name, "messages": msgs, "temperature": self.temperature}
        if self.tools:
            body["tools"] = [{"type": "function", "function": t} for t in self.tools]
            body["tool_choice"] = "auto"
        url = base + "/chat/completions"
        data = _post(url, {"Authorization": "Bearer " + key, "Content-Type": "application/json"}, body)
        um = data.get("usage") or {}
        self._record(um.get("prompt_tokens", 0), um.get("completion_tokens", 0))
        ch = (data.get("choices") or [{}])[0]
        msg = ch.get("message") or {}
        keep = {"role": "assistant", "content": msg.get("content") or ""}
        if msg.get("tool_calls"):
            keep["tool_calls"] = msg["tool_calls"]
        if msg.get("reasoning_content"):
            keep["reasoning_content"] = msg["reasoning_content"]
        self.messages.append(keep)
        calls = []
        for tc in msg.get("tool_calls") or []:
            fn = tc.get("function", {})
            try:
                args = json.loads(fn.get("arguments") or "{}")
            except json.JSONDecodeError:
                args = {"_raw": fn.get("arguments")}
            calls.append({"id": tc.get("id"), "name": fn.get("name"), "args": args if isinstance(args, dict) else {}})
        return {"text": (msg.get("content") or "").strip(), "tool_calls": calls, "finish": ch.get("finish_reason")}


def _gemini_schema(s):
    if isinstance(s, dict):
        return {k: _gemini_schema(v) for k, v in s.items() if k not in ("additionalProperties", "$schema", "strict")}
    if isinstance(s, list):
        return [_gemini_schema(x) for x in s]
    return s


def ask(model, system, prompt, usage=None, on_usage=None):
    s = Session(model, system, usage=usage, on_usage=on_usage)
    s.add_user(prompt)
    return s.step()["text"]
