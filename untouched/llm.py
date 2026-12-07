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


def resolve_models():
    """Returns dict worker/strong/orchestrator/note."""
    load_env()
    worker = os.environ.get("UNTOUCHED_WORKER", "caimex:deepseek-v4-1-flash-1017")
    strong = os.environ.get("UNTOUCHED_STRONG", "caimex:gemini-4-neon")
    note = ""
    if not caimex_ok():
        if worker.startswith("caimex:"):
            worker = "gemini:gemini-3.1-flash-lite"
        if strong.startswith("caimex:"):
            strong = "gemini:gemini-3.5-flash"
        note = "CAIMEX_BASE_URL not set: falling back to Gemini direct"
    return {"worker": worker, "strong": strong, "orchestrator": strong, "note": note}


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
