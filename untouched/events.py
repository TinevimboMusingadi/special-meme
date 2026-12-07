"""Per-run event bus. Stores the full history so SSE clients can replay, then stream live."""
import json
import threading
import time


class EventBus:
    def __init__(self, run_id, sink=None):
        self.run_id = run_id
        self.t0 = time.time()
        self.history = []
        self.closed = False
        self._lock = threading.Lock()
        self._sinks = [sink] if sink else []

    def add_sink(self, fn):
        self._sinks.append(fn)

    def emit(self, type_, agent="orchestrator", **data):
        ev = {"type": type_, "t": round(time.time() - self.t0, 2), "agent": agent}
        ev.update(data)
        with self._lock:
            ev["seq"] = len(self.history)
            self.history.append(ev)
        for s in self._sinks:
            try:
                s(ev)
            except Exception:
                pass
        if type_ == "done":
            self.closed = True
        return ev

    def to_jsonl(self):
        return "\n".join(json.dumps(e, default=str) for e in self.history)


RUNS = {}  # run_id -> {"bus": EventBus, "result": dict|None, "workspace": Workspace|None}
