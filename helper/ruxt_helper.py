#!/usr/bin/env python3
"""RuXt helper — localhost control plane so the PWA can start/stop/restart the app.

Listens on 127.0.0.1:54321 (override RUXT_HELPER_PORT).
Starts the dashboard with node server.js on 12345 when that file is the app,
otherwise starts server.py on the same port.
"""

from __future__ import annotations

import hashlib
import json
import mimetypes
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

HELPER_PORT = int(os.environ.get("RUXT_HELPER_PORT") or "54321")
WORKSPACE_PORT = int(os.environ.get("RUXT_WORKSPACE_PORT") or "12345")
# Hide console windows when pythonw shells out to netstat/taskkill/PowerShell on Windows.
# The Microsoft Store version: Node.js and Python stay in the app package, and only the Store updates RuXt.
STORE = os.environ.get("RUXT_STORE") == "1"
# The Mac app (release/mac) works the same way: its programs stay inside the signed app.
MAC_APP = os.environ.get("RUXT_APP") == "mac"
BUNDLED = STORE or MAC_APP
_CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
ALLOWED_ORIGINS = frozenset(
    {
        f"http://127.0.0.1:{WORKSPACE_PORT}",
        f"http://localhost:{WORKSPACE_PORT}",
        f"http://127.0.0.1:{HELPER_PORT}",
        f"http://localhost:{HELPER_PORT}",
        "null",  # some offline / file contexts
    }
)


def _win_kwargs() -> dict:
    """Subprocess kwargs so Windows console tools do not flash a terminal."""
    if not _CREATE_NO_WINDOW:
        return {}
    return {"creationflags": _CREATE_NO_WINDOW}

_lock = threading.Lock()
_stub_lock = threading.Lock()
_child: subprocess.Popen | None = None
_stub_httpd: ThreadingHTTPServer | None = None  # only used in --workspace-stub child
_stub_proc: subprocess.Popen | None = None  # parent helper owns this child
_exiting = False  # /exit was asked: start nothing again


def ruxt_home() -> Path:
    raw = (os.environ.get("RUXT_HOME") or "").strip()
    if raw:
        return Path(raw).expanduser()
    if sys.platform == "win32":
        return Path(os.environ.get("USERPROFILE") or Path.home()) / "RuXt"
    return Path.home() / "RuXt"


def _has_app(folder: Path) -> bool:
    return (folder / "server.js").is_file() or (folder / "server.py").is_file()


def workspace_root() -> Path:
    home = ruxt_home()
    home_ws = home / "workspace"
    env = (os.environ.get("RUXT_WORKSPACE_ROOT") or "").strip()
    if env:
        root = Path(env).expanduser()
        # Brew Cellar installs may lack catalog packs; prefer a seeded ~/RuXt/workspace.
        if (
            _has_app(home_ws)
            and (home_ws / "catalog.json").is_file()
            and not (root / "catalog.json").is_file()
        ):
            return home_ws
        return root
    if _has_app(home_ws):
        return home_ws
    # Dev / setup-from-folder: helper living inside the workspace tree
    here = Path(__file__).resolve().parent.parent
    if _has_app(here):
        return here
    return home_ws


def _python_is_310_plus(exe: Path) -> bool:
    try:
        proc = subprocess.run(
            [str(exe), "-c", "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)"],
            capture_output=True,
            timeout=6,
            check=False,
        )
        return proc.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def venv_python(ws: Path) -> Path:
    """Prefer RuXt's venv, then any Python 3.10+ — never silently stick on Apple 3.9."""
    home = ruxt_home()
    if sys.platform == "win32":
        candidates = [
            home / ".venv" / "Scripts" / "pythonw.exe",
            home / ".venv" / "Scripts" / "python.exe",
            ws / ".venv" / "Scripts" / "pythonw.exe",
            ws / ".venv" / "Scripts" / "python.exe",
        ]
    else:
        candidates = [
            home / ".venv" / "bin" / "python",
            ws / ".venv" / "bin" / "python",
        ]
        for name in ("python3.13", "python3.12", "python3.11", "python3.10", "python3"):
            found = shutil.which(name)
            if found:
                candidates.append(Path(found))
    for c in candidates:
        if c.is_file() and _python_is_310_plus(c):
            return c
    if _python_is_310_plus(Path(sys.executable)):
        return Path(sys.executable)
    # Last resort: current interpreter (may be too old — start will still try).
    return Path(sys.executable)


def log_path() -> Path:
    if sys.platform == "darwin":
        p = Path.home() / "Library" / "Logs" / "RuXt" / "helper.log"
    elif sys.platform == "win32" and STORE:
        # The Microsoft Store app's writes to AppData go to a hidden per-app folder, so keep the log with RuXt's
        # other logs, where people and support can find it.
        p = ruxt_home() / "logs" / "helper.log"
    elif sys.platform == "win32":
        local = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        p = Path(local) / "RuXt" / "logs" / "helper.log"
    else:
        p = Path(os.environ.get("XDG_STATE_HOME") or (Path.home() / ".local" / "state")) / "ruxt" / "helper.log"
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def log(msg: str) -> None:
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n"
    try:
        with log_path().open("a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass


def workspace_up(port: int = WORKSPACE_PORT) -> bool:
    """True only when the real RuXt server answers /api/version with a build id."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/version", timeout=1.5) as resp:
            if not (200 <= getattr(resp, "status", 200) < 300):
                return False
            try:
                body = resp.read().decode("utf-8", errors="replace")
                data = json.loads(body) if body.strip() else {}
            except (json.JSONDecodeError, UnicodeDecodeError):
                return False
            if data.get("offline") or data.get("stub"):
                return False
            return bool(data.get("build"))
    except (urllib.error.URLError, TimeoutError, OSError):
        return False


def ui_root() -> Path:
    return workspace_root() / "desktop" / "ui"


def _wait_workspace_port_free(*, seconds: float = 5.0) -> bool:
    """True when nothing is LISTENing on the workspace port."""
    deadline = time.time() + seconds
    while time.time() < deadline:
        if not pids_on_port(WORKSPACE_PORT):
            return True
        time.sleep(0.05)
    return not pids_on_port(WORKSPACE_PORT)


def _process_command_line(pid: int) -> str:
    """Best-effort command line for *pid* (empty when unknown)."""
    if pid <= 0:
        return ""
    try:
        out = subprocess.check_output(
            ["ps", "-p", str(pid), "-o", "args="],
            text=True,
            errors="replace",
            timeout=3,
        )
        return (out or "").strip()
    except (subprocess.SubprocessError, OSError):
        return ""


def _offline_page_answers() -> bool:
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{WORKSPACE_PORT}/api/version", timeout=1.5).close()
    except urllib.error.HTTPError as error:
        try:
            return bool(json.loads(error.read().decode("utf-8")).get("stub"))
        except (OSError, ValueError, AttributeError):
            return False
    except (urllib.error.URLError, TimeoutError, OSError):
        return False
    return False


def _is_stub_listener_pid(pid: int) -> bool:
    """True when *pid* looks like our ``--workspace-stub`` child (never the real server)."""
    if pid <= 0 or pid == os.getpid():
        return False
    # Never treat the tracked server.py child as a stub.
    if _child is not None and _child.pid == pid:
        return False
    if sys.platform == "win32":
        # The offline page says so itself; no need to look into other processes.
        return pid in pids_on_port(WORKSPACE_PORT) and _offline_page_answers()
    args = _process_command_line(pid)
    if not args:
        return False
    return "--workspace-stub" in args and "ruxt_helper" in args


def stop_workspace_stub() -> None:
    """Stop the offline stub child only — never kill server.py on the same port."""
    global _stub_proc, _stub_httpd
    proc = None
    httpd = None
    with _stub_lock:
        proc = _stub_proc
        _stub_proc = None
        httpd = _stub_httpd
        _stub_httpd = None
    # In-process stub (only in the --workspace-stub child process).
    if httpd is not None:
        try:
            httpd.shutdown()
        except Exception:
            pass
        try:
            httpd.server_close()
        except Exception:
            pass
        try:
            httpd.socket.close()
        except Exception:
            pass
    if proc is not None:
        pid = proc.pid
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    try:
                        proc.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        pass
        except Exception:
            if pid:
                _kill_pid(pid, force=True)
        log(f"stub child stopped pid={pid}")
    # Only clear orphaned stub children we lost track of — never a live server.py.
    for pid in list(pids_on_port(WORKSPACE_PORT)):
        if _is_stub_listener_pid(pid):
            log(f"stub stop: clearing orphan stub pid={pid}")
            _kill_pid(pid, force=True)
    # Wait only while a stub still holds the port (real server may already be bound).
    deadline = time.time() + 3.0
    while time.time() < deadline:
        leftovers = [p for p in pids_on_port(WORKSPACE_PORT) if _is_stub_listener_pid(p)]
        if not leftovers:
            break
        time.sleep(0.05)


def ensure_workspace_stub() -> bool:
    """Park an offline page on :WORKSPACE_PORT via a child process when the real server is down."""
    global _stub_proc
    if _exiting:
        return False
    if workspace_up():
        stop_workspace_stub()
        return False
    with _stub_lock:
        if _stub_proc is not None and _stub_proc.poll() is None:
            return True
        listeners = [pid for pid in pids_on_port(WORKSPACE_PORT) if pid != os.getpid()]
        if listeners:
            # Never kill a starting/running server.py — only orphan stub children.
            if _child is not None and _child.poll() is None and _child.pid in listeners:
                log(f"stub skipped: server child {_child.pid} still holding {WORKSPACE_PORT}")
                return False
            stubs = [pid for pid in listeners if _is_stub_listener_pid(pid)]
            others = [pid for pid in listeners if pid not in stubs]
            for pid in stubs:
                log(f"stub clearing orphan stub pid={pid}")
                _kill_pid(pid, force=True)
            if others:
                log(f"stub skipped: foreign pid(s) on {WORKSPACE_PORT}: {others}")
                return False
            if not _wait_workspace_port_free(seconds=3.0):
                log(f"stub skipped: still held after clear {pids_on_port(WORKSPACE_PORT)}")
                return False
        helper_py = Path(__file__).resolve()
        py = sys.executable
        env = os.environ.copy()
        env["RUXT_WORKSPACE_PORT"] = str(WORKSPACE_PORT)
        env["RUXT_HELPER_PORT"] = str(HELPER_PORT)
        env["RUXT_HOME"] = str(ruxt_home())
        env["RUXT_WORKSPACE_ROOT"] = str(workspace_root())
        try:
            stub_kwargs: dict = {
                "cwd": str(workspace_root()),
                "env": env,
                "stdout": subprocess.DEVNULL,
                "stderr": subprocess.DEVNULL,
            }
            if sys.platform == "win32":
                stub_kwargs["creationflags"] = _CREATE_NO_WINDOW
            else:
                stub_kwargs["start_new_session"] = True
            _stub_proc = subprocess.Popen(
                [py, str(helper_py), "--workspace-stub"],
                **stub_kwargs,
            )
        except OSError as e:
            log(f"stub spawn failed on {WORKSPACE_PORT}: {e}")
            _stub_proc = None
            return False
        # Wait briefly for child to bind.
        for _ in range(20):
            if _stub_proc.poll() is not None:
                log(f"stub child exited early code={_stub_proc.returncode}")
                _stub_proc = None
                return False
            if pids_on_port(WORKSPACE_PORT):
                log(f"stub child listening on 127.0.0.1:{WORKSPACE_PORT} pid={_stub_proc.pid}")
                return True
            time.sleep(0.05)
        log(f"stub child started but port {WORKSPACE_PORT} not up yet pid={_stub_proc.pid}")
        return True


def run_workspace_stub_forever() -> int:
    """Child entry: serve offline-boot on the workspace port until killed."""
    global _stub_httpd
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", WORKSPACE_PORT), WorkspaceStubHandler)
        httpd.daemon_threads = True
    except OSError as e:
        log(f"stub child bind failed on {WORKSPACE_PORT}: {e}")
        return 1
    _stub_httpd = httpd
    log(f"stub child serving 127.0.0.1:{WORKSPACE_PORT} pid={os.getpid()}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        try:
            httpd.server_close()
        except Exception:
            pass
    return 0


class WorkspaceStubHandler(BaseHTTPRequestHandler):
    """Minimal 127.0.0.1 workspace port — RuXt offline UI instead of browser connection errors."""

    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        log("stub %s - %s" % (self.address_string(), fmt % args))

    def _local_only(self) -> bool:
        host = (self.headers.get("Host") or "").split(":")[0].strip().lower()
        if host and host not in ("127.0.0.1", "localhost", ""):
            return False
        peer = self.client_address[0] if self.client_address else ""
        return peer in ("127.0.0.1", "::1", "localhost")

    def _json(self, code: int, body: dict) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _html(self, code: int, body: bytes) -> None:
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _bytes(self, code: int, body: bytes, content_type: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _serve_ui_file(self, rel: str) -> bool:
        rel = rel.lstrip("/")
        if not rel or ".." in rel or rel.startswith("/"):
            return False
        path = ui_root() / rel
        try:
            path = path.resolve()
            root = ui_root().resolve()
        except OSError:
            return False
        if not str(path).startswith(str(root) + os.sep) and path != root:
            return False
        if not path.is_file():
            return False
        mime, _ = mimetypes.guess_type(str(path))
        if not mime:
            mime = "application/octet-stream"
        try:
            data = path.read_bytes()
        except OSError:
            return False
        self._bytes(200, data, mime)
        return True

    def do_GET(self) -> None:
        if not self._local_only():
            self.send_error(403)
            return
        path = urlparse(self.path).path
        if path == "/api/version":
            return self._json(
                503,
                {"ok": False, "offline": True, "stub": True, "port": WORKSPACE_PORT},
            )
        if path.startswith("/api/"):
            return self._json(503, {"ok": False, "offline": True, "stub": True})
        if path in ("/", "/index.html", "/offline-boot.html"):
            return self._html(200, offline_boot_html())
        rel = unquote(path)
        if self._serve_ui_file(rel):
            return
        accept = self.headers.get("Accept") or ""
        if "text/html" in accept:
            return self._html(200, offline_boot_html())
        self.send_error(404)


def pids_on_port(port: int) -> list[int]:
    """PIDs that are LISTENing on ``port`` (not mere clients — Chrome ESTABLISHED used to false-positive)."""
    pids: list[int] = []
    if sys.platform == "win32":
        try:
            out = subprocess.check_output(
                ["netstat", "-ano", "-p", "tcp"],
                text=True,
                errors="replace",
                timeout=8,
                **_win_kwargs(),
            )
        except (subprocess.SubprocessError, OSError):
            return []
        needle = f":{port}"
        for line in out.splitlines():
            if "LISTENING" not in line.upper() and "LISTEN" not in line.upper():
                continue
            if needle not in line:
                continue
            parts = line.split()
            if not parts:
                continue
            try:
                pids.append(int(parts[-1]))
            except ValueError:
                continue
        return sorted(set(pids))

    try:
        # LISTEN only — ``lsof -ti :port`` also matches Chrome clients and blocked Start.
        out = subprocess.check_output(
            ["lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN", "-t"],
            text=True,
            errors="replace",
            timeout=5,
        )
        for tok in out.split():
            try:
                pids.append(int(tok))
            except ValueError:
                continue
    except (subprocess.SubprocessError, OSError, FileNotFoundError):
        # Fallback: ss (Linux)
        try:
            out = subprocess.check_output(
                ["ss", "-ltnp", f"sport = :{port}"],
                text=True,
                errors="replace",
                timeout=5,
            )
            import re

            for m in re.finditer(r"pid=(\d+)", out):
                pids.append(int(m.group(1)))
        except (subprocess.SubprocessError, OSError, FileNotFoundError):
            pass
    return sorted(set(pids))


def _kill_pid(pid: int, *, force: bool = False) -> None:
    if pid <= 0 or pid == os.getpid():
        return
    if sys.platform == "win32":
        args = ["taskkill", "/PID", str(pid), "/T"]
        if force:
            args.append("/F")
        subprocess.run(args, capture_output=True, timeout=15, **_win_kwargs())
        return
    sig = signal.SIGKILL if force else signal.SIGTERM
    try:
        os.killpg(pid, sig)
    except (ProcessLookupError, PermissionError, OSError):
        try:
            os.kill(pid, sig)
        except (ProcessLookupError, PermissionError, OSError):
            pass


def _stop_flag_module():
    ws = workspace_root()
    if (ws / "runtime" / "workspace_stop_flag.py").is_file():
        if str(ws) not in sys.path:
            sys.path.insert(0, str(ws))
        try:
            from runtime import workspace_stop_flag as mod  # noqa: WPS433

            return mod
        except ImportError:
            pass
    return None


def _mark_user_stopped() -> None:
    mod = _stop_flag_module()
    if mod:
        mod.mark_user_stopped()
        return
    p = ruxt_home() / "state" / "workspace-user-stopped"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("1\n", encoding="utf-8")


def _clear_user_stopped() -> None:
    mod = _stop_flag_module()
    if mod:
        mod.clear_user_stopped()
        return
    p = ruxt_home() / "state" / "workspace-user-stopped"
    try:
        p.unlink(missing_ok=True)
    except OSError:
        pass


def _user_requested_stop() -> bool:
    mod = _stop_flag_module()
    if mod:
        return mod.user_requested_stop()
    return (ruxt_home() / "state" / "workspace-user-stopped").is_file()


def offline_boot_html() -> bytes:
    ws = workspace_root()
    candidates = [
        ws / "desktop" / "ui" / "offline-boot.html",
        Path(__file__).resolve().parent.parent / "desktop" / "ui" / "offline-boot.html",
    ]
    raw = ""
    for p in candidates:
        if p.is_file():
            raw = p.read_text(encoding="utf-8")
            break
    if not raw:
        raw = "<!DOCTYPE html><html><body><p>RuXt offline page missing.</p></body></html>"
    # Rewrite whatever defaults are in the file (old 8890/8892 or current 54321/12345).
    raw = re.sub(
        r'(name="ruxt-helper-port"\s+content=")(\d+)(")',
        rf"\g<1>{HELPER_PORT}\3",
        raw,
        count=1,
    )
    raw = re.sub(
        r'(name="ruxt-workspace-port"\s+content=")(\d+)(")',
        rf"\g<1>{WORKSPACE_PORT}\3",
        raw,
        count=1,
    )
    raw = re.sub(
        r'(meta\[name="ruxt-helper-port"\]\?\.content\s*\|\|\s*")(\d+)(")',
        rf"\g<1>{HELPER_PORT}\3",
        raw,
        count=1,
    )
    raw = re.sub(
        r'(meta\[name="ruxt-workspace-port"\]\?\.content\s*\|\|\s*")(\d+)(")',
        rf"\g<1>{WORKSPACE_PORT}\3",
        raw,
        count=1,
    )
    return raw.encode("utf-8")


def maybe_autostart_workspace() -> None:
    if _user_requested_stop():
        log("autostart skipped (user quit RuXt)")
        ensure_workspace_stub()
        return
    if workspace_up():
        stop_workspace_stub()
        return
    log("autostarting workspace after helper login start")
    out = start_workspace()
    if not out.get("ok"):
        log(f"autostart failed: {out.get('error')}")
    if not workspace_up():
        ensure_workspace_stub()
    else:
        stop_workspace_stub()


def stop_workspace() -> dict:
    global _child
    with _lock:
        stopped: list[int] = []
        if _child is not None and _child.poll() is None:
            pid = _child.pid
            _kill_pid(pid, force=False)
            try:
                _child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                _kill_pid(pid, force=True)
                try:
                    _child.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    pass
            stopped.append(pid)
            _child = None

        for pid in pids_on_port(WORKSPACE_PORT):
            if pid in stopped:
                continue
            _kill_pid(pid, force=False)
            stopped.append(pid)
        time.sleep(0.4)
        still = pids_on_port(WORKSPACE_PORT)
        for pid in still:
            _kill_pid(pid, force=True)
            if pid not in stopped:
                stopped.append(pid)
        time.sleep(0.3)
        _mark_user_stopped()
        out = {
            "ok": not workspace_up(),
            "stoppedPids": stopped,
            "workspaceUp": workspace_up(),
        }
    ensure_workspace_stub()
    return out


def node_binary() -> str | None:
    """Node used to start the dashboard. Prefer the copy install.sh places in ~/RuXt/.node."""
    own = (os.environ.get("RUXT_NODE") or "").strip()
    if BUNDLED and own and Path(own).is_file():
        return own
    candidates = [
        ruxt_home() / ".node" / "bin" / "node",
        ruxt_home() / ".node" / "node.exe",
        Path("/opt/homebrew/bin/node"),
        Path("/usr/local/bin/node"),
    ]
    for candidate in candidates:
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    found = shutil.which("node")
    return found or None


def start_workspace(*, after_crash: bool = False) -> dict:
    global _child
    with _lock:
        if after_crash and _user_requested_stop():
            # Stop was pressed while this restart was waiting for its turn.
            return {"ok": False, "error": "RuXt was stopped on purpose.", "workspaceUp": False}
        if workspace_up():
            _clear_user_stopped()
            stop_workspace_stub()
            return {"ok": True, "alreadyRunning": True, "workspaceUp": True}

        stop_workspace_stub()
        if not _wait_workspace_port_free(seconds=5.0):
            leftover = pids_on_port(WORKSPACE_PORT)
            # Explicit Start: free the port of orphan stubs and stale servers.
            for pid in leftover:
                if pid == os.getpid():
                    continue
                log(f"start: clearing listener pid={pid} on {WORKSPACE_PORT}")
                _kill_pid(pid, force=True)
            if not _wait_workspace_port_free(seconds=3.0):
                ensure_workspace_stub()
                return {
                    "ok": False,
                    "error": (
                        f"Port {WORKSPACE_PORT} still in use "
                        f"(pids={pids_on_port(WORKSPACE_PORT)}). "
                        "Quit RuXt helper from Activity Monitor and try Start again."
                    ),
                    "workspaceUp": False,
                }

        _clear_user_stopped()
        ws = workspace_root()
        server_js = ws / "server.js"
        server_py = ws / "server.py"
        use_node = server_js.is_file() and not server_py.is_file()
        if not use_node and not server_py.is_file():
            ensure_workspace_stub()
            return {
                "ok": False,
                "error": f"server.js or server.py not found at {ws}",
                "workspaceUp": False,
            }

        py = venv_python(ws)
        node = node_binary() or "node"
        env = os.environ.copy()
        # LaunchAgents often have a thin PATH — brew/npm/CLIs live under these dirs.
        try:
            sys.path.insert(0, str(ws))
            from runtime.subprocess_util import enrich_path_value  # noqa: WPS433

            env["PATH"] = enrich_path_value(env.get("PATH", ""))
        except Exception:
            home = Path.home()
            extras = [
                str(ruxt_home() / ".node" / "bin"),
                str(home / ".local" / "bin"),
                "/opt/homebrew/bin",
                "/usr/local/bin",
            ]
            env["PATH"] = os.pathsep.join(extras) + os.pathsep + env.get("PATH", "")
        if node_binary():
            env["PATH"] = str(Path(node).parent) + os.pathsep + env.get("PATH", "")
        env["RUXT_WORKSPACE_ROOT"] = str(ws)
        env["RUXT_WORKSPACE_PORT"] = str(WORKSPACE_PORT)
        env["PORT"] = str(WORKSPACE_PORT)
        env["RUXT_PORT"] = str(WORKSPACE_PORT)
        env["RUXT_HOME"] = str(ruxt_home())
        log_file = ruxt_home() / "logs" / "workspace-server.log"
        log_file.parent.mkdir(parents=True, exist_ok=True)

        log_start = [0]

        def _native_module_mismatch() -> bool:
            # better-sqlite3 was built by a different Node than the one starting RuXt
            # (for example npm ran under nvm, the helper uses Homebrew's node).
            try:
                with log_file.open("r", encoding="utf-8", errors="replace") as fh:
                    fh.seek(log_start[0])
                    text = fh.read()
            except OSError:
                return False
            return "NODE_MODULE_VERSION" in text or "ERR_DLOPEN_FAILED" in text

        def _rebuild_native_modules() -> bool:
            bin_dir = Path(node).parent if os.path.isabs(node) else None
            names = ["npm.cmd", "npm"] if sys.platform == "win32" else ["npm"]
            npm = next((str(bin_dir / n) for n in names if bin_dir and (bin_dir / n).is_file()), None)
            npm = npm or shutil.which("npm", path=env.get("PATH"))
            if not npm:
                log("rebuild: npm not found next to node; cannot rebuild better-sqlite3")
                return False
            log(f"rebuild: better-sqlite3 for {node} using {npm}")
            try:
                r = subprocess.run([npm, "rebuild", "better-sqlite3"], cwd=str(ws), env=env,
                                   capture_output=True, text=True, timeout=600)
            except (OSError, subprocess.TimeoutExpired) as e:
                log(f"rebuild failed: {e}")
                return False
            with log_file.open("a", encoding="utf-8") as fh:
                fh.write(f"[helper] npm rebuild better-sqlite3 exited {r.returncode}\n{(r.stdout or '')[-2000:]}{(r.stderr or '')[-2000:]}\n")
            return r.returncode == 0

        def _spawn() -> subprocess.Popen:
            try:
                log_start[0] = log_file.stat().st_size
            except OSError:
                log_start[0] = 0
            out_f = log_file.open("a", encoding="utf-8")
            kwargs: dict = {
                "cwd": str(ws),
                "env": env,
                "stdout": out_f,
                "stderr": subprocess.STDOUT,
            }
            if sys.platform == "win32":
                # CREATE_NO_WINDOW: pythonw parent must not flash a console for server.py.
                kwargs["creationflags"] = (
                    subprocess.CREATE_NEW_PROCESS_GROUP | _CREATE_NO_WINDOW  # type: ignore[attr-defined]
                )
            else:
                kwargs["start_new_session"] = True
            if use_node:
                return subprocess.Popen([node, "server.js"], **kwargs)
            return subprocess.Popen([str(py), "-u", "server.py"], **kwargs)

        try:
            _child = _spawn()
        except OSError as e:
            ensure_workspace_stub()
            return {"ok": False, "error": str(e), "workspaceUp": False}

        for attempt in range(2):
            for _ in range(40):
                if workspace_up():
                    stop_workspace_stub()
                    return {
                        "ok": True,
                        "pid": _child.pid if _child else None,
                        "workspaceUp": True,
                    }
                if _child and _child.poll() is not None:
                    # Bind race with stub — free port and retry once.
                    if attempt == 0 and int(_child.returncode or 0) != 0:
                        log(
                            f"server exited {_child.returncode}; "
                            "retrying after stub stop"
                        )
                        if use_node and not BUNDLED and _native_module_mismatch():
                            _rebuild_native_modules()
                        stop_workspace_stub()
                        _wait_workspace_port_free(seconds=3.0)
                        for pid in list(pids_on_port(WORKSPACE_PORT)):
                            if pid != os.getpid():
                                _kill_pid(pid, force=True)
                        time.sleep(0.3)
                        try:
                            _child = _spawn()
                        except OSError as e:
                            ensure_workspace_stub()
                            return {"ok": False, "error": str(e), "workspaceUp": False}
                        break
                    ensure_workspace_stub()
                    return {
                        "ok": False,
                        "error": f"server exited with code {_child.returncode}",
                        "workspaceUp": False,
                        "log": str(log_file),
                    }
                time.sleep(0.25)
            else:
                # inner for completed without break → timed out this attempt
                break
            continue

        up = workspace_up()
        if up:
            stop_workspace_stub()
        else:
            ensure_workspace_stub()
        return {
            "ok": up,
            "pid": _child.pid if _child else None,
            "workspaceUp": up,
            "error": None if up else "Server did not become ready in time",
            "log": str(log_file),
        }


def restart_workspace() -> dict:
    stop = stop_workspace()
    start = start_workspace()
    return {"ok": bool(start.get("ok")), "stop": stop, "start": start, "workspaceUp": workspace_up()}


DEFAULT_UPDATE_ORIGIN = "https://agent.ruxt.org"


def _update_manifest_url() -> str:
    explicit = (os.environ.get("RUXT_UPDATE_URL") or "").strip()
    if explicit:
        return explicit
    origin = (os.environ.get("RUXT_UPDATE_ORIGIN") or DEFAULT_UPDATE_ORIGIN).strip().rstrip("/")
    return f"{origin}/version.json"


def _ssl_context():
    """Match workspace http_client CA handling for macOS python.org builds."""
    import ssl

    ctx = ssl.create_default_context()
    for pem in (
        "/etc/ssl/cert.pem",
        "/private/etc/ssl/cert.pem",
        "/opt/homebrew/etc/openssl@3/cert.pem",
        "/usr/local/etc/openssl@3/cert.pem",
    ):
        p = Path(pem)
        if p.is_file():
            try:
                ctx.load_verify_locations(str(p))
                return ctx
            except ssl.SSLError:
                continue
    try:
        import certifi

        ctx.load_verify_locations(certifi.where())
    except ImportError:
        pass
    return ctx


def _resolve_update() -> tuple[str, str]:
    """(zip address, sha256) from RuXt's own version.json. Never from the request that asked for the update."""
    manifest_url = _update_manifest_url()
    req = urllib.request.Request(
        manifest_url,
        headers={"Accept": "application/json", "User-Agent": "RuXt-helper-update/1"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=12, context=_ssl_context()) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    data = data if isinstance(data, dict) else {}
    zip_url = str(data.get("zipUrl") or "").strip()
    sha256 = str(data.get("sha256") or "").strip().lower()
    # Plain http only when the version file itself is on plain http (a local test site).
    if not (zip_url.startswith("https://") or (zip_url.startswith("http://") and manifest_url.startswith("http://"))):
        raise ValueError("the update site did not give a safe download address")
    if not re.fullmatch(r"[0-9a-f]{64}", sha256):
        raise ValueError("the update site did not publish a checksum")
    return zip_url, sha256


def _file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _download_file(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "RuXt-helper-update/1"}, method="GET")
    with urllib.request.urlopen(req, timeout=120, context=_ssl_context()) as resp, dest.open("wb") as out:
        shutil.copyfileobj(resp, out)


_REQUIRED_PACK_FILES = (
    "server.py",
    "helper/ruxt_helper.py",
    "desktop/ui/app.js",
    "desktop/ui/index.html",
    "runtime/paths.py",
    "VERSION",
    "PACK_BUILD.txt",
)


def _pack_missing_required(staged: Path) -> list[str]:
    """Return relative paths the updater must have before replacing workspace."""
    if (staged / "server.js").is_file():
        required = ("server.js", "dist/index.html", "VERSION", "package.json")
    else:
        required = _REQUIRED_PACK_FILES
    missing: list[str] = []
    for rel in required:
        if not (staged / rel).is_file():
            missing.append(rel)
    return missing


def _restore_workspace_backup(ws: Path, backup: Path) -> bool:
    """Best-effort restore of workspace from update backup. Returns True on success."""
    try:
        if ws.exists():
            shutil.rmtree(ws, ignore_errors=True)
        if backup.exists():
            backup.rename(ws)
            return ws.exists() and _has_app(ws)
    except OSError as e:
        log(f"update: restore backup failed: {e}")
    return False


def _preserve_dashboard_data(ws: Path, backup: Path) -> None:
    """Keep the user's own files when a helper update replaces the tree: data/ (chats, settings),
    outputs/ (files agents made) and any agent in agents/ that the new pack doesn't ship."""
    if not (ws / "server.js").is_file():
        return
    for name in ("data", "outputs"):
        src = backup / name
        if not src.is_dir():
            continue
        dest = ws / name
        try:
            if dest.exists():
                shutil.rmtree(dest, ignore_errors=True)
            shutil.copytree(src, dest)
        except OSError as e:
            log(f"update: could not keep {name} folder: {e}")
    agents = backup / "agents"
    if agents.is_dir():
        for agent in agents.iterdir():
            target = ws / "agents" / agent.name
            if agent.is_dir() and not target.exists():
                try:
                    shutil.copytree(agent, target)
                except OSError as e:
                    log(f"update: could not keep agent {agent.name}: {e}")


def _refresh_node_deps(ws: Path) -> str | None:
    """Install dashboard npm packages. Returns an error string, or None on success."""
    if not (ws / "package.json").is_file() or not (ws / "server.js").is_file():
        return None
    node = node_binary()
    if not node:
        return "This update needs Node.js 20 or newer. Re-run the installer from https://agent.ruxt.org/install.sh"
    # On Windows the plain "npm" file beside node.exe is a shell script Windows cannot start.
    name = "npm.cmd" if sys.platform == "win32" else "npm"
    npm = str(Path(node).with_name(name))
    if not Path(npm).is_file():
        npm = shutil.which(name) or ""
    if not npm:
        return "npm was not found next to Node.js."
    env = os.environ.copy()
    env["PATH"] = str(Path(node).parent) + os.pathsep + env.get("PATH", "")
    try:
        proc = subprocess.run(
            [npm, "install", "--omit=dev"],
            cwd=str(ws),
            env=env,
            check=False,
            capture_output=True,
            text=True,
            timeout=300,
            **_win_kwargs(),
        )
    except (OSError, subprocess.TimeoutExpired) as e:
        return f"npm install failed: {e}"
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "npm install failed").strip()
        return tail[-500:]
    return None


def _refresh_venv_deps(ws: Path) -> None:
    req = ws / "requirements.txt"
    if not req.is_file():
        return
    py = venv_python(ws)
    try:
        subprocess.run(
            [str(py), "-m", "pip", "install", "-q", "-r", str(req)],
            cwd=str(ws),
            check=False,
            capture_output=True,
            text=True,
            timeout=300,
            **_win_kwargs(),
        )
    except (OSError, subprocess.TimeoutExpired) as e:
        log(f"update: pip refresh failed: {e}")


def update_workspace() -> dict:
    """Download the live pack zip, replace ~/RuXt/workspace only, restart.

    Preserves agents/, sessions/, settings.json, calendar/, and other RuXt home
    data outside workspace/.
    """
    if BUNDLED:
        return {"ok": False, "error": "Download the new RuXt app to update." if MAC_APP else "The Microsoft Store updates this RuXt.", "workspaceUp": workspace_up()}
    home = ruxt_home()
    ws = home / "workspace"
    if not _has_app(ws):
        return {
            "ok": False,
            "error": f"No installed workspace at {ws}. Run install.sh first.",
            "workspaceUp": workspace_up(),
        }

    try:
        zip_url, expected_sha256 = _resolve_update()
    except Exception as e:  # noqa: BLE001
        log(f"update: version check failed: {e}")
        return {"ok": False, "error": f"Could not check for the update: {e}. Nothing was changed.", "workspaceUp": workspace_up()}

    log(f"update: downloading {zip_url}")
    tmp = Path(tempfile.mkdtemp(prefix="ruxt-update-"))
    zip_path = tmp / "ruxt-workspace.zip"
    extract_dir = tmp / "out"
    backup = home / f"workspace.bak-update-{int(time.time())}"
    try:
        try:
            _download_file(zip_url, zip_path)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as e:
            return {"ok": False, "error": f"Download failed: {e}", "zipUrl": zip_url, "workspaceUp": workspace_up()}

        if _file_sha256(zip_path) != expected_sha256:
            return {"ok": False, "error": "Update checksum did not match. Nothing was changed.", "zipUrl": zip_url, "workspaceUp": workspace_up()}

        if not zipfile.is_zipfile(zip_path):
            return {"ok": False, "error": "Downloaded file is not a zip", "zipUrl": zip_url, "workspaceUp": workspace_up()}

        extract_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zip_path, "r") as zf:
            zf.extractall(extract_dir)

        staged = extract_dir / "ruxt-workspace"
        if not _has_app(staged):
            # flat zip fallback
            candidates = [p for p in extract_dir.iterdir() if p.is_dir()]
            staged = candidates[0] if len(candidates) == 1 else extract_dir
        missing = _pack_missing_required(staged)
        if (staged / "server.js").is_file() and node_binary() is None:
            return {
                "ok": False,
                "error": "This update needs Node.js 20 or newer. Re-run the installer from https://agent.ruxt.org/install.sh",
                "zipUrl": zip_url,
                "workspaceUp": workspace_up(),
            }
        if missing:
            return {
                "ok": False,
                "error": (
                    "Update pack is incomplete (missing "
                    + ", ".join(missing[:6])
                    + ("…" if len(missing) > 6 else "")
                    + "). Keeping your current workspace."
                ),
                "zipUrl": zip_url,
                "missing": missing,
                "workspaceUp": workspace_up(),
            }

        stop = stop_workspace()
        log(f"update: stopped workspace ok={stop.get('ok')}")

        staged_copy = tmp / "staged-workspace"
        try:
            if backup.exists():
                shutil.rmtree(backup, ignore_errors=True)
            # Copy into a temp tree first so a mid-copy failure never leaves
            # ~/RuXt/workspace half-replaced.
            shutil.copytree(staged, staged_copy)
            missing_copy = _pack_missing_required(staged_copy)
            if missing_copy:
                return {
                    "ok": False,
                    "error": "Staged update lost required files before replace.",
                    "missing": missing_copy,
                    "zipUrl": zip_url,
                    "workspaceUp": workspace_up(),
                }
            ws.rename(backup)
            staged_copy.rename(ws)
            _preserve_dashboard_data(ws, backup)
            node_err = _refresh_node_deps(ws)
            if node_err:
                restored = _restore_workspace_backup(ws, backup)
                return {
                    "ok": False,
                    "error": f"{node_err}. Previous workspace restored." if restored else node_err,
                    "restored": restored,
                    "zipUrl": zip_url,
                    "workspaceUp": workspace_up(),
                }
            # Pack zip often lands without +x (zip -X / Python extract). Fix helpers.
            for rel in (
                "helper/ruxt_helper.py",
                "runtime/bin/RuXtMacStt.app/Contents/MacOS/RuXtMacStt",
                "runtime/bin/ruxt-mac-stt",
                "scripts/ruxt",
                "scripts/install.sh",
                "scripts/setup-from-folder.sh",
            ):
                p = ws / rel
                if p.is_file():
                    try:
                        p.chmod(p.stat().st_mode | 0o755)
                    except OSError:
                        pass
        except OSError as e:
            _restore_workspace_backup(ws, backup)
            return {
                "ok": False,
                "error": f"Could not replace workspace: {e}",
                "zipUrl": zip_url,
                "workspaceUp": workspace_up(),
            }

        _refresh_venv_deps(ws)
        start = start_workspace()
        if start.get("ok") and (ws / "helper" / "ruxt_helper.py").is_file():
            shutil.rmtree(backup, ignore_errors=True)
            return {
                "ok": True,
                "zipUrl": zip_url,
                "stop": stop,
                "start": start,
                "workspaceUp": workspace_up(),
                "workspaceRoot": str(ws),
                "error": None,
            }

        err = start.get("error") or "Update applied but server did not start"
        log(f"update: start failed after replace: {err} — restoring backup")
        restored = _restore_workspace_backup(ws, backup)
        start_again = start_workspace() if restored else {"ok": False, "error": "restore failed"}
        return {
            "ok": False,
            "zipUrl": zip_url,
            "stop": stop,
            "start": start,
            "restored": restored,
            "restartAfterRestore": start_again,
            "workspaceUp": workspace_up(),
            "workspaceRoot": str(ws),
            "error": f"{err}. Previous workspace restored." if restored else err,
        }
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def complete_dashboard_onboarding() -> None:
    """Mark setup finished so the dashboard can open with a plain address."""
    token_path = data_dir() / "ruxt-local-session.token"
    token = token_path.read_text(encoding="utf-8").strip() if token_path.is_file() else ""
    base = f"http://127.0.0.1:{WORKSPACE_PORT}"
    request = urllib.request.Request(f"{base}/api/workspace", headers={"Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=4) as response:
        payload = json.loads(response.read().decode("utf-8"))
    if not isinstance(payload, dict):
        return
    settings = payload.get("settings") if isinstance(payload.get("settings"), dict) else {}
    onboarding = settings.get("onboarding") if isinstance(settings.get("onboarding"), dict) else {}
    if onboarding.get("complete") is True:
        return
    onboarding["complete"] = True
    onboarding["step"] = 0
    settings["onboarding"] = onboarding
    payload["settings"] = settings
    body = json.dumps(payload).encode("utf-8")
    save = urllib.request.Request(
        f"{base}/api/workspace",
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "x-ruxt-local-token": token,
            "Origin": base,
        },
        method="POST",
    )
    with urllib.request.urlopen(save, timeout=4) as response:
        response.read()


def open_workspace_in_browser() -> dict:
    """Open the dashboard in Chrome or Edge."""
    url = f"http://127.0.0.1:{WORKSPACE_PORT}/"
    if sys.platform == "darwin":
        for app in ("Google Chrome", "Microsoft Edge", "Chromium"):
            try:
                r = subprocess.run(
                    ["open", "-a", app, url],
                    capture_output=True,
                    timeout=8,
                )
            except (OSError, subprocess.SubprocessError):
                continue
            if r.returncode == 0:
                log(f"open-app via {app}")
                return {"ok": True, "app": app, "url": url}
        try:
            subprocess.run(["open", url], capture_output=True, timeout=8)
            return {"ok": True, "app": "default", "url": url}
        except (OSError, subprocess.SubprocessError) as e:
            return {"ok": False, "error": str(e), "url": url}
    if sys.platform == "win32":
        # Chrome first, then Edge, wherever they are installed (also Chrome installed for one user, in LOCALAPPDATA).
        for browser in [p for b in ("chrome", "edge") for p in _browser_paths(b)]:
            if browser.is_file():
                try:
                    subprocess.Popen([browser, url], close_fds=True)
                    return {"ok": True, "app": browser, "url": url}
                except OSError:
                    continue
        try:
            os.startfile(url)  # type: ignore[attr-defined]
            return {"ok": True, "app": "default", "url": url}
        except OSError as e:
            return {"ok": False, "error": str(e), "url": url}
    # Linux
    for cmd in (
        ["google-chrome", url],
        ["google-chrome-stable", url],
        ["chromium-browser", url],
        ["chromium", url],
        ["microsoft-edge", url],
        ["xdg-open", url],
    ):
        try:
            r = subprocess.run(cmd, capture_output=True, timeout=8)
        except (OSError, subprocess.SubprocessError):
            continue
        if r.returncode == 0:
            return {"ok": True, "app": cmd[0], "url": url}
    return {"ok": False, "error": "no browser found", "url": url}


def open_control_center() -> dict:
    """Windows: the Control Center in a window of its own, without browser tabs. Edge is part of Windows."""
    url = f"http://127.0.0.1:{HELPER_PORT}/?window={'store' if STORE else '1'}"
    if sys.platform != "win32":
        return {"ok": False, "error": "Only for Windows.", "url": url}
    # The RuXt app (RuXt.exe) shows it in a real window and opens one window only. The ZIP version keeps it in
    # <RuXt>\app; the Microsoft Store version in its package, beside node\ (RUXT_NODE is <package>\node\node.exe).
    app = ruxt_home() / "app" / "RuXt.exe"
    if STORE:
        own = (os.environ.get("RUXT_NODE") or "").strip()
        app = Path(own).parent.parent / "RuXt.exe" if own else Path("")
    if own_app := app.is_file():
        try:
            # --window-only: whoever asked (Start RuXt, the installer) opens the dashboard itself.
            subprocess.Popen([str(app), "--window-only"], close_fds=True)
            return {"ok": True, "app": "RuXt Control Center", "url": url}
        except OSError:
            pass
    if own_app:
        return {"ok": False, "error": "RuXt.exe could not be started.", "url": url}
    for browser_id in ("edge", "chrome"):
        for browser in _browser_paths(browser_id):
            if browser.is_file():
                try:
                    subprocess.Popen([str(browser), f"--app={url}"], close_fds=True)
                    return {"ok": True, "app": "RuXt Control Center", "url": url}
                except OSError:
                    continue
    return {"ok": False, "error": "Edge and Chrome were not found.", "url": url}


BROWSERS = (
    ("chrome", "Google Chrome", "Chrome"),
    ("edge", "Microsoft Edge", "Edge"),
)


def _browser_paths(browser_id: str) -> list:
    """Places each browser is usually installed, per platform."""
    if sys.platform == "darwin":
        app = "Google Chrome.app" if browser_id == "chrome" else "Microsoft Edge.app"
        return [Path("/Applications") / app, Path.home() / "Applications" / app]
    if sys.platform == "win32":
        roots = [os.environ.get(k) for k in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")]
        rel = (
            Path("Google") / "Chrome" / "Application" / "chrome.exe"
            if browser_id == "chrome"
            else Path("Microsoft") / "Edge" / "Application" / "msedge.exe"
        )
        return [Path(r) / rel for r in roots if r]
    names = ("google-chrome", "google-chrome-stable") if browser_id == "chrome" else ("microsoft-edge", "microsoft-edge-stable")
    found = [shutil.which(n) for n in names]
    return [Path(f) for f in found if f]


def find_browsers() -> list:
    """Chrome and Edge on this computer: the browsers that can install RuXt as an app."""
    out = []
    for browser_id, name, short in BROWSERS:
        path = next((p for p in _browser_paths(browser_id) if p.exists()), None)
        if path:
            out.append({"id": browser_id, "name": name, "short": short, "path": str(path)})
    return out


def open_in_browser(browser_id: str, target: str) -> dict:
    """Open RuXt in Chrome or Edge. Only RuXt's own local addresses can be opened."""
    url = (
        f"http://127.0.0.1:{HELPER_PORT}/install.html"
        if target == "install"
        else f"http://127.0.0.1:{WORKSPACE_PORT}/"
    )
    browser = next((b for b in find_browsers() if b["id"] == browser_id), None)
    if not browser:
        return {"ok": False, "error": "That browser isn't on this computer.", "url": url}
    try:
        if sys.platform == "darwin":
            r = subprocess.run(["open", "-a", browser["path"], url], capture_output=True, timeout=8)
            if r.returncode != 0:
                raise OSError((r.stderr or b"").decode("utf-8", "replace").strip() or "open failed")
        else:
            subprocess.Popen([browser["path"], url], close_fds=True)
    except (OSError, subprocess.SubprocessError) as e:
        return {"ok": False, "error": str(e), "url": url}
    log(f"open-in-browser via {browser['name']}: {url}")
    return {"ok": True, "browser": browser["id"], "name": browser["name"], "url": url}


def status_payload() -> dict:
    return {
        "helper": True,
        "ownPagesOnly": True,  # other websites are refused; server.js replaces helpers without this
        "platform": sys.platform,
        "helperPort": HELPER_PORT,
        "workspacePort": WORKSPACE_PORT,
        "workspaceUp": workspace_up(),
        "workspaceRoot": str(workspace_root()),
        "ruxtHome": str(ruxt_home()),
        "pids": pids_on_port(WORKSPACE_PORT),
        "helperPid": os.getpid(),
        "appInstalled": control_center_installed(),
    }


def helper_ui_root() -> Path:
    """Reconnect page served by this helper. Installed copies keep it next to the app."""
    candidates = [
        workspace_root() / "desktop" / "ui" / "helper",
        Path(__file__).resolve().parent.parent / "desktop" / "ui" / "helper",
    ]
    for folder in candidates:
        if (folder / "index.html").is_file():
            return folder
    return candidates[-1]


def control_status_payload() -> dict:
    """Shape the reconnect page expects, filled from this helper."""
    up = workspace_up()
    root = str(workspace_root())
    return {
        "ok": True,
        "ready": up,
        "bridge": up,
        "dashboard": up,
        "occupied": False,
        "root": root,
        "platform": sys.platform,
        "dashboardMs": 1 if up else None,
        "bridgeMs": 1 if up else None,
        "url": f"http://127.0.0.1:{WORKSPACE_PORT}/",
        "appInstalled": control_center_installed(),
        "upSince": int(_up_since * 1000) if up and _up_since else None,
        "helperSince": int(_helper_started * 1000),
        "port": WORKSPACE_PORT,
        "portOwner": port_owner(),
        "node": node_version(),
        "pack": (Path(root) / "server.js").is_file(),
        **version_info(),
        "settings": {"active": "", "tested": {}, "disabled": [], "configs": {}},
        "inventory": {},
    }


# RuXt's own pages: the dashboard and this helper. "null" is left out, because any site can send it.
OWN_PAGE_ORIGINS = frozenset(o for o in ALLOWED_ORIGINS if o != "null")
UNINSTALL_ORIGINS = OWN_PAGE_ORIGINS
# The Control Center's own page: the only one that may change AI servers through this helper.
CONTROL_ORIGINS = frozenset({f"http://127.0.0.1:{HELPER_PORT}", f"http://localhost:{HELPER_PORT}"})


def control_center_file() -> Path:
    return data_dir() / "control-center.json"


def windows_exe() -> bool:
    """RuXt.exe (release/windows/control-center.c) of the Windows ZIP or Setup.exe is the Control Center app here."""
    return not STORE and (ruxt_home() / "app" / "RuXt.exe").is_file()


def control_center_installed() -> bool:
    # The Microsoft Store app is the Control Center itself (release/windows/control-center.c), so there is no web app to install.
    if STORE or (ruxt_home() / "app" / "RuXt.exe").is_file():
        return True
    try:
        return bool(json.loads(control_center_file().read_text(encoding="utf-8")).get("installed"))
    except (OSError, ValueError):
        return False


def mark_control_center_installed(how: str) -> None:
    path = control_center_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"installed": True, "how": how[:40], "at": int(time.time())}), encoding="utf-8")


def dashboard_call(method: str, path: str, body: dict | None = None, timeout: float = 8) -> tuple[int, dict]:
    """Call the dashboard's API as RuXt itself, with its local session key (never sent to the page)."""
    token_path = data_dir() / "ruxt-local-session.token"
    token = token_path.read_text(encoding="utf-8").strip() if token_path.is_file() else ""
    base = f"http://127.0.0.1:{WORKSPACE_PORT}"
    headers = {"Accept": "application/json", "x-ruxt-local-token": token, "Origin": base}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, json.loads(response.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as error:
        try:
            return error.code, json.loads(error.read().decode("utf-8") or "{}")
        except ValueError:
            return error.code, {"error": f"RuXt answered {error.code}."}


AI_CACHE_LOCK = threading.Lock()


def control_ai(fresh: bool) -> dict:
    """The same AI server list as Settings › AI Servers. When RuXt is stopped, the last one seen."""
    cache = data_dir() / "control-center-ai.json"
    if workspace_up():
        try:
            code, tools = dashboard_call("GET", "/api/tools?fresh=1" if fresh else "/api/tools", timeout=20 if fresh else 8)
            _, setup = dashboard_call("GET", "/api/tools/setup")
            if code == 200 and isinstance(tools.get("catalog"), list):
                result = {
                    "ok": True,
                    "online": True,
                    "checkedAt": int(time.time() * 1000),
                    "catalog": tools["catalog"],
                    # The AI server picked in Settings (not the engine behind it), as Settings shows it.
                    "defaultProvider": tools.get("defaultChoice") or tools.get("defaultProvider"),
                    "keyStore": tools.get("keyStore") or "",
                    "priority": tools.get("priority") or [],
                    "jobs": (setup or {}).get("jobs") or {},
                }
                with AI_CACHE_LOCK:
                    try:
                        cache.parent.mkdir(parents=True, exist_ok=True)
                        cache.write_text(json.dumps(result), encoding="utf-8")
                    except OSError:
                        pass
                return result
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
            log(f"control center could not read AI servers: {error}")
    try:
        saved = json.loads(cache.read_text(encoding="utf-8"))
        saved.update({"ok": True, "online": False, "jobs": {}})
        return saved
    except (OSError, ValueError):
        return {"ok": True, "online": False, "catalog": [], "defaultProvider": None, "jobs": {}}


CONTROL_AI_ACTIONS = {
    "default": ("POST", "/api/tools/preferences"),
    "order": ("POST", "/api/tools/preferences"),
    "enable": ("POST", "/api/tools/preferences"),
    "install": ("POST", "/api/tools/setup/install"),
    "cancel": ("POST", "/api/tools/setup/cancel"),
    "sign-in": ("POST", "/api/tools/setup/sign-in"),
    "key": ("POST", "/api/ai/keys"),
    "key-remove": ("POST", "/api/ai/keys/remove"),
    "open": ("POST", "/api/tools/open-workspace"),
}


def control_ai_action(action: str, body: dict) -> tuple[int, dict]:
    if action not in CONTROL_AI_ACTIONS:
        return 404, {"ok": False, "error": "not found"}
    if not workspace_up():
        return 503, {"ok": False, "error": "RuXt is stopped. Start it first."}
    if action == "order":
        order = body.get("order") if isinstance(body.get("order"), list) else []
        order = [str(x)[:80] for x in order[:80]]
        if not order or not all(re.fullmatch(r"[A-Za-z0-9._-]{1,80}", x) for x in order):
            return 400, {"ok": False, "error": "Choose AI servers to put in order."}
        try:
            code, result = dashboard_call("POST", "/api/tools/preferences", {"priority": order}, timeout=30)
            if code == 200:
                add_event("info", f"AI line-up changed in the Control Center: {order[0]} is the default")
            return code, result
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
            return 502, {"ok": False, "error": f"RuXt didn't answer: {error}"}
    ident = str(body.get("id") or "")[:80]
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", ident):
        return 400, {"ok": False, "error": "Choose an AI server."}
    method, path = CONTROL_AI_ACTIONS[action]
    if action == "default":
        payload = {"default": ident}
    elif action == "enable":
        payload = {"enabled": {ident: bool(body.get("on"))}}
    elif action == "key":
        payload = {"id": ident, "key": str(body.get("key") or "")[:2000]}
    elif action == "open":
        payload = {"provider": ident, "agent": ""}
    else:
        payload = {"id": ident}
    try:
        return dashboard_call(method, path, payload, timeout=30)
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
        return 502, {"ok": False, "error": f"RuXt didn't answer: {error}"}


# ---------- Control Center monitor: kept here so the Live Monitor is full when the app opens ----------
MONITOR_LOCK = threading.Lock()
MONITOR_STEP = 5                      # seconds between RuXt checks
MONITOR_KEEP = 24 * 3600              # keep a day of checks
AI_STEP = 60                          # seconds between AI server checks
_checks: list = []                    # [t_ms, dashboard_ms or None]
_ai_checks: dict = {}                 # id -> [[t_ms, 1 connected / 0 not]]
_events: list = []                    # [{"t", "kind", "text"}], newest last
_up_since: float | None = None        # when RuXt was last seen starting (seconds)
_helper_started = time.time()
_version_cache: dict = {"at": 0.0, "data": None}
_node_cache: dict = {"at": 0.0, "version": None}


def _events_file() -> Path:
    return data_dir() / "control-center-events.json"


def _load_events() -> None:
    global _events
    try:
        saved = json.loads(_events_file().read_text(encoding="utf-8"))
        if isinstance(saved, list):
            _events = [e for e in saved if isinstance(e, dict)][-200:]
    except (OSError, ValueError):
        _events = []


def add_event(kind: str, text: str) -> None:
    """kind: ok (green), bad (red), warn (amber), info (grey)."""
    with MONITOR_LOCK:
        _events.append({"t": int(time.time() * 1000), "kind": kind, "text": text[:160]})
        del _events[:-200]
        snapshot = list(_events)
    try:
        _events_file().parent.mkdir(parents=True, exist_ok=True)
        _events_file().write_text(json.dumps(snapshot), encoding="utf-8")
    except OSError:
        pass


def _dashboard_ms() -> int | None:
    started = time.time()
    return int((time.time() - started) * 1000) if workspace_up() else None


def _process_age(pid: int) -> float | None:
    """Seconds a process has been running (macOS and Linux)."""
    if sys.platform == "win32" or pid <= 0:
        return None
    try:
        raw = subprocess.run(["ps", "-o", "etime=", "-p", str(pid)], capture_output=True, text=True, timeout=3).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None
    if not raw:
        return None
    days, _, rest = raw.rpartition("-")
    parts = [int(x) for x in rest.split(":") if x.isdigit()]
    while len(parts) < 3:
        parts.insert(0, 0)
    return (int(days) if days.isdigit() else 0) * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2]


def _guess_up_since() -> float | None:
    for pid in pids_on_port(WORKSPACE_PORT):
        if _is_stub_listener_pid(pid):
            continue
        age = _process_age(pid)
        if age is not None:
            return time.time() - age
    return None


def _ai_ready_ids(result: dict, tracked: set) -> tuple[dict, set]:
    """({id: name or None for not ready}, ids switched off). Switched-off ones aren't tracked:
    turning an AI server off in RuXt isn't a failure."""
    out: dict = {}
    off: set = set()
    for row in result.get("catalog") or []:
        if not isinstance(row, dict) or row.get("group") == "desktop" or row.get("runner") is False:
            continue
        ident = str(row.get("id"))
        if row.get("enabled") is False:
            off.add(ident)
        elif row.get("status") == "connected":
            out[ident] = str(row.get("name") or ident)
        elif ident in tracked:
            out[ident] = None
    return out, off


def monitor_loop() -> None:
    global _up_since
    _load_events()
    add_event("info", "Helper started")
    was_up: bool | None = None
    known_ai: dict = {}
    next_ai = 0.0
    while True:
        now = time.time()
        ms = _dashboard_ms()
        up = ms is not None
        with MONITOR_LOCK:
            _checks.append([int(now * 1000), ms])
            cut = int((now - MONITOR_KEEP) * 1000)
            while _checks and _checks[0][0] < cut:
                _checks.pop(0)
        if up and was_up is None:
            _up_since = _guess_up_since() or now
        elif up and was_up is False:
            _up_since = now
            add_event("ok", "RuXt is running again")
        elif not up and was_up:
            _up_since = None
            add_event("bad", "RuXt stopped")
        was_up = up
        if up and now >= next_ai:
            next_ai = now + AI_STEP
            try:
                refresh_version_info()
            except Exception as error:  # noqa: BLE001
                log(f"monitor: version check failed: {error}")
            try:
                result = control_ai(False)
                if result.get("online"):
                    names = {str(r.get("id")): str(r.get("name") or r.get("id")) for r in result.get("catalog") or [] if isinstance(r, dict)}
                    with MONITOR_LOCK:
                        tracked = set(_ai_checks)
                    ready, off = _ai_ready_ids(result, tracked)
                    t = int(now * 1000)
                    with MONITOR_LOCK:
                        for ident in (set(ready) | tracked) - off:
                            series = _ai_checks.setdefault(ident, [])
                            series.append([t, 1 if ready.get(ident) else 0])
                            while series and series[0][0] < cut:
                                series.pop(0)
                    for ident in ready:
                        state = bool(ready.get(ident))
                        if ident in known_ai and known_ai[ident] != state:
                            name = names.get(ident, ident)
                            add_event("ok" if state else "warn", f"{name} is ready again" if state else f"{name} is no longer ready")
                        known_ai[ident] = state
            except Exception as error:  # noqa: BLE001
                log(f"monitor: AI check failed: {error}")
        time.sleep(max(0.5, MONITOR_STEP - (time.time() - now)))


def control_history(range_s: int) -> dict:
    """Checks for the Live Monitor, thinned to about 300 points per line."""
    range_s = max(60, min(MONITOR_KEEP, range_s))
    now_ms = int(time.time() * 1000)
    cut = now_ms - range_s * 1000
    with MONITOR_LOCK:
        points = [p for p in _checks if p[0] >= cut]
        ai = {k: [p for p in v if p[0] >= cut] for k, v in _ai_checks.items()}
        events = [e for e in _events if e.get("t", 0) >= now_ms - MONITOR_KEEP * 1000][-60:]
    step = max(1, len(points) // 300)
    thin = []
    for i in range(0, len(points), step):
        chunk = points[i:i + step]
        good = [p[1] for p in chunk if p[1] is not None]
        # A failed check stays visible however much it's thinned.
        thin.append([chunk[-1][0], max(good) if len(good) == len(chunk) else None])
    return {
        "ok": True,
        "now": now_ms,
        "range": range_s,
        "step": MONITOR_STEP,
        "helperSince": int(_helper_started * 1000),
        "dashboard": thin,
        "ai": {k: v for k, v in ai.items() if v},
        "events": events,
    }


def node_version() -> str | None:
    if time.time() - _node_cache["at"] < 300:
        return _node_cache["version"]
    version = None
    node = node_binary()
    if node:
        try:
            version = subprocess.run([node, "-v"], capture_output=True, text=True, timeout=5, **_win_kwargs()).stdout.strip() or None
        except (OSError, subprocess.SubprocessError):
            version = None
    _node_cache.update(at=time.time(), version=version)
    return version


def local_version() -> str:
    for folder in (workspace_root(), Path(__file__).resolve().parent.parent):
        try:
            return (folder / "VERSION").read_text(encoding="utf-8").strip()
        except OSError:
            continue
    return ""


def refresh_version_info() -> None:
    """Ask RuXt for the newest version, at most once an hour. Runs in the monitor thread only:
    RuXt's check goes to agent.ruxt.org and can take seconds, so it must never hold up /control/status."""
    if time.time() - _version_cache["at"] > 3600 and workspace_up():
        try:
            code, data = dashboard_call("GET", "/api/updates/live", timeout=10)
            if code == 200 and data.get("ok"):
                _version_cache.update(at=time.time(), data={"latest": data.get("remoteVersion") or "", "updateAvailable": bool(data.get("updateAvailable"))})
            else:
                _version_cache["at"] = time.time() - 3300  # try again in 5 minutes
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            _version_cache["at"] = time.time() - 3300


def version_info() -> dict:
    """This RuXt's version, and the newest one from the last background check."""
    info = {"version": local_version(), "latest": "", "updateAvailable": False}
    info.update(_version_cache["data"] or {})
    return info


def port_owner() -> str:
    """Who holds RuXt's port: ruxt, waiting (the helper's offline page), other, or free."""
    if workspace_up():
        return "ruxt"
    pids = pids_on_port(WORKSPACE_PORT)
    if not pids:
        return "free"
    return "waiting" if all(_is_stub_listener_pid(pid) for pid in pids) else "other"


def data_dir() -> Path:
    raw = (os.environ.get("RUXT_DATA_DIR") or "").strip()
    return Path(raw).expanduser() if raw else workspace_root() / "data"


def is_dev_copy() -> bool:
    # The developer's own copy builds the packs; it must never be uninstalled from the app.
    return (workspace_root() / "scripts" / "package-fresh.sh").is_file()


def uninstall_backup() -> tuple[Path, str]:
    """Stop the dashboard so the database is quiet, then zip everything the user would lose: data (chats,
    settings, memory), agents and outputs (files agents made). Returns a temp file, as outputs can be large."""
    stop_workspace()
    time.sleep(0.5)
    name = time.strftime("RuXt-backup-%Y-%m-%d-%H%M.zip")
    fd, tmp = tempfile.mkstemp(prefix="ruxt-backup-", suffix=".zip")
    os.close(fd)
    target = Path(tmp)
    write_backup(target)
    return target, name


def write_backup(target: Path) -> None:
    """Zip the user's own files to *target*. An unreadable file stops it, so nothing is removed after a partial backup."""
    data = data_dir()
    ws = workspace_root()
    try:
        with open(target, "wb") as out, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, strict_timestamps=False) as zf:
            for top, folder in (("data", data), ("agents", ws / "agents"), ("outputs", ws / "outputs")):
                if not folder.is_dir():
                    continue
                for path in sorted(folder.rglob("*")):
                    rel = path.relative_to(folder)
                    if not path.is_file():
                        continue
                    if top == "data" and (rel.parts[0] == "logs" or path.name.endswith(".sqlite-shm")):
                        continue
                    zf.write(path, Path(top) / rel)
            owner = ws / "ruxt-owner.json"
            if owner.is_file():
                zf.write(owner, "ruxt-owner.json")
    except BaseException:
        target.unlink(missing_ok=True)
        raise


def start_uninstall() -> dict:
    """Run the uninstaller (ruxt-windows.cjs or uninstall.sh) from a temp copy, detached: it stops this helper and deletes its folder."""
    ws = workspace_root()
    win = sys.platform == "win32"
    script = ws / "scripts" / ("ruxt-windows.cjs" if win else "uninstall.sh")
    if not script.is_file():
        return {"ok": False, "error": "The uninstall script is missing from this RuXt folder."}
    tmp_dir = Path(tempfile.gettempdir())
    copy = tmp_dir / f"ruxt-uninstall-{os.getpid()}{script.suffix}"
    shutil.copy2(script, copy)
    log_path = tmp_dir / "ruxt-uninstall.log"
    env = {
        **os.environ,
        "RUXT_UNINSTALL_YES": "1",
        "RUXT_UNINSTALL_BACKUP": "0",  # the browser already downloaded the backup
        "RUXT_UNINSTALL_DELAY": "2",  # let this reply reach the page first
        "RUXT_HOME": str(ruxt_home()),
        "RUXT_WORKSPACE_ROOT": str(ws),
        "RUXT_WORKSPACE_PORT": str(WORKSPACE_PORT),
        "RUXT_HELPER_PORT": str(HELPER_PORT),
    }
    out = open(log_path, "w", encoding="utf-8")
    if win:
        cmd = [node_binary() or "node", str(copy), "uninstall"]
        subprocess.Popen(cmd, cwd=str(tmp_dir), env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=out,
                         creationflags=0x08000000 | 0x00000200)  # no window, own process group
    else:
        subprocess.Popen(["/bin/bash", str(copy)], cwd=str(tmp_dir), env=env, stdin=subprocess.DEVNULL,
                         stdout=out, stderr=out, start_new_session=True)
    log(f"uninstall started: {copy}")
    return {"ok": True, "log": str(log_path)}


class HelperHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        log("%s - %s" % (self.address_string(), fmt % args))

    def _cors(self) -> None:
        origin = self.headers.get("Origin") or ""
        if origin in ALLOWED_ORIGINS or origin.startswith("http://127.0.0.1:") or origin.startswith(
            "http://localhost:"
        ):
            self.send_header("Access-Control-Allow-Origin", origin or "*")
        else:
            self.send_header("Access-Control-Allow-Origin", f"http://127.0.0.1:{WORKSPACE_PORT}")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Vary", "Origin")

    def _json(self, code: int, body: dict) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self._cors()
        self.end_headers()
        self.wfile.write(raw)

    def _html(self, code: int, body: bytes) -> None:
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def _bytes(self, code: int, body: bytes, content_type: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def _serve_helper_file(self, rel: str) -> bool:
        rel = unquote(rel).lstrip("/")
        if not rel or ".." in rel.split("/"):
            return False
        root = helper_ui_root().resolve()
        path = (root / rel).resolve()
        if rel == "ai-logos.js":
            # One copy of the AI server logos, shared with RuXt Settings: the dashboard's own file.
            path = (root.parents[2] / "dist" / "ai-logos.js").resolve()
        elif path != root and root not in path.parents:
            return False
        if not path.is_file():
            return False
        mime, _ = mimetypes.guess_type(str(path))
        if path.suffix == ".webmanifest":
            mime = "application/manifest+json"
        elif path.suffix == ".js":
            mime = "text/javascript; charset=utf-8"
        elif path.suffix in {".html", ".css", ".svg"}:
            mime = f"{mime or 'text/plain'}; charset=utf-8"
        if not mime:
            mime = "application/octet-stream"
        try:
            data = path.read_bytes()
        except OSError:
            return False
        self._bytes(200, data, mime)
        return True

    def _local_only(self) -> bool:
        host = (self.headers.get("Host") or "").split(":")[0].strip().lower()
        if host and host not in ("127.0.0.1", "localhost", ""):
            return False
        peer = self.client_address[0] if self.client_address else ""
        return peer in ("127.0.0.1", "::1", "localhost")

    def _own_page_or_program(self) -> bool:
        """Browsers always name the page behind a POST (Origin): only RuXt's own pages may start, stop or
        update it. No Origin means a program on this computer, such as the installer's curl."""
        origin = self.headers.get("Origin")
        if origin is not None:
            return origin.strip().lower() in OWN_PAGE_ORIGINS
        return (self.headers.get("Sec-Fetch-Site") or "none").strip().lower() in ("none", "same-origin")

    def do_OPTIONS(self) -> None:
        if not self._local_only():
            self.send_error(403)
            return
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        if not self._local_only():
            return self._json(403, {"ok": False, "error": "localhost only"})
        path = (self.path or "/").split("?", 1)[0].rstrip("/") or "/"
        if path == "/status":
            return self._json(200, status_payload())
        if path == "/control/status":
            return self._json(200, control_status_payload())
        if path == "/control/history":
            query = (self.path or "").split("?", 1)[-1]
            match = re.search(r"(?:^|&)range=(\d+)", query)
            return self._json(200, control_history(int(match.group(1)) if match else 3600))
        if path == "/control/ai":
            fresh = "fresh=1" in (self.path or "").split("?", 1)[-1].split("&")
            return self._json(200, control_ai(fresh))
        if path == "/browsers":
            return self._json(200, {"ok": True, "browsers": [{k: b[k] for k in ("id", "name", "short")} for b in find_browsers()]})
        if (STORE or windows_exe()) and path in ("/install", "/install.html", "/install.js", "/manifest.webmanifest", "/sw.js"):
            # The Microsoft Store app and RuXt.exe are the Control Center (a real window), so there is no web app to install.
            if path in ("/install", "/install.html"):
                self.send_response(302)
                self.send_header("Location", "/")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            return self._json(404, {"ok": False, "error": "not found"})
        if path in ("/", "/index.html") and "install=1" in (self.path or "").split("?", 1)[-1].split("&") and not (STORE or windows_exe()):
            # Older setup screens sent people here to install: the install page is /install.html.
            self.send_response(302)
            self.send_header("Location", "/install.html")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path in ("/", "/index.html"):
            index = helper_ui_root() / "index.html"
            if index.is_file():
                return self._bytes(200, index.read_bytes(), "text/html; charset=utf-8")
            return self._html(200, offline_boot_html())
        if path == "/install":
            path = "/install.html"
        if path in ("/offline-boot", "/offline-boot.html"):
            return self._html(200, offline_boot_html())
        if self._serve_helper_file(path):
            return
        return self._json(404, {"ok": False, "error": "not found"})

    def do_POST(self) -> None:
        if not self._local_only():
            return self._json(403, {"ok": False, "error": "localhost only"})
        if not self._own_page_or_program():
            return self._json(403, {"ok": False, "error": "This web page may not use RuXt."})
        path = (self.path or "/").split("?", 1)[0].rstrip("/") or "/"
        length = int(self.headers.get("Content-Length") or 0)
        raw_body = self.rfile.read(length) if length else b""
        body: dict = {}
        if raw_body:
            try:
                parsed = json.loads(raw_body.decode("utf-8"))
                if isinstance(parsed, dict):
                    body = parsed
            except (UnicodeDecodeError, json.JSONDecodeError):
                body = {}
        from_app = (self.headers.get("Origin") or "") in CONTROL_ORIGINS
        if path in ("/start", "/restart") and from_app:
            add_event("info", "Start RuXt pressed in the Control Center" if path == "/start" else "Restart RuXt pressed in the Control Center")
        if path == "/start":
            return self._json(200, start_workspace())
        if path == "/stop":
            return self._json(200, stop_workspace())
        if path == "/exit":
            # The installer and the uninstaller ask RuXt to close completely, so its files are free.
            global _exiting
            _exiting = True
            stopped = stop_workspace()
            self._json(200, {"ok": bool(stopped.get("ok"))})
            threading.Timer(0.3, _exit_now).start()
            return None
        if path == "/restart":
            return self._json(200, restart_workspace())
        if path == "/control/installed" or path.startswith("/control/ai/"):
            # Only the Control Center's own page, with a JSON body (a form or another site can't).
            origin = self.headers.get("Origin") or ""
            json_body = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower() == "application/json"
            if origin not in CONTROL_ORIGINS or not json_body:
                return self._json(403, {"ok": False, "error": "Only the RuXt Control Center can do this."})
            if path == "/control/installed":
                try:
                    mark_control_center_installed(str(body.get("how") or "app"))
                except OSError as error:
                    return self._json(500, {"ok": False, "error": str(error)})
                return self._json(200, {"ok": True, "appInstalled": True})
            code, result = control_ai_action(path.rsplit("/", 1)[-1], body)
            return self._json(code, result)
        if path == "/control/action":
            action = str(body.get("action") or "")
            if action in {"start", "restart", "restart-local"}:
                result = start_workspace() if action == "start" else restart_workspace()
                result["result"] = "Dashboard restarted." if result.get("ok") else result.get("error") or "Could not restart."
                return self._json(200 if result.get("ok") else 503, result)
            return self._json(400, {"ok": False, "error": "Connect AI tools in the dashboard at http://127.0.0.1:12345/."})
        if path == "/update":
            return self._json(200, update_workspace())
        if path == "/open-in-browser":
            browser_id = str(body.get("browser") or "")
            target = "install" if body.get("target") == "install" else "dashboard"
            if browser_id not in {b[0] for b in BROWSERS}:
                return self._json(400, {"ok": False, "error": "Choose Chrome or Edge."})
            result = open_in_browser(browser_id, target)
            return self._json(200 if result.get("ok") else 500, result)
        if path in ("/uninstall", "/uninstall/backup"):
            # Destructive: only RuXt's own pages may ask, with a JSON body (so a plain form or
            # no-cors request from another site can't), and only when the user typed UNINSTALL.
            origin = self.headers.get("Origin") or ""
            json_body = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower() == "application/json"
            if origin not in UNINSTALL_ORIGINS or not json_body or body.get("confirm") != "UNINSTALL":
                return self._json(403, {"ok": False, "error": "Uninstall must be started from RuXt's Settings."})
            if is_dev_copy():
                return self._json(409, {"ok": False, "error": "This is a RuXt development copy, so uninstall is turned off here."})
            if path == "/uninstall/backup":
                try:
                    backup, name = uninstall_backup()
                except (OSError, ValueError, zipfile.BadZipFile, zipfile.LargeZipFile) as error:
                    return self._json(500, {"ok": False, "error": f"Could not make the backup: {error}"})
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(backup.stat().st_size))
                self.send_header("Content-Disposition", f'attachment; filename="{name}"')
                self.send_header("Access-Control-Expose-Headers", "Content-Disposition")
                self.send_header("Cache-Control", "no-store")
                self._cors()
                self.end_headers()
                try:
                    with open(backup, "rb") as src:
                        shutil.copyfileobj(src, self.wfile, 1 << 20)
                finally:
                    backup.unlink(missing_ok=True)
                return
            result = start_uninstall()
            return self._json(200 if result.get("ok") else 500, result)
        if path == "/open-control-center":
            return self._json(200, open_control_center())
        if path == "/open-app":
            if not workspace_up():
                start_workspace()
            if body.get("installed"):
                try:
                    complete_dashboard_onboarding()
                except (urllib.error.URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError) as error:
                    log(f"could not finish setup before opening dashboard: {error}")
            if body.get("replace"):
                return self._json(200, {"ok": True, "url": f"http://127.0.0.1:{WORKSPACE_PORT}/", "opened": False})
            return self._json(200, open_workspace_in_browser())
        return self._json(404, {"ok": False, "error": "not found"})


# The server ends with this code when it wants to be started again (after a database restore).
RESTART_EXIT_CODE = 75
CRASH_RESTART_TRIES = 3
CRASH_RESTART_WINDOW = 600.0


def _server_crashed() -> bool:
    """True when the dashboard ended by itself. False when someone stopped it, and while a server
    still runs: one that is only busy must never be replaced."""
    if _user_requested_stop():
        return False
    if _child is not None:
        code = _child.poll()
        if code is None or code == 0:
            return False
        if code in (-signal.SIGTERM, -signal.SIGINT, -getattr(signal, "SIGKILL", 9)):
            return False
    return all(pid == os.getpid() or _is_stub_listener_pid(pid) for pid in pids_on_port(WORKSPACE_PORT))


def _exit_now() -> None:
    stop_workspace_stub()
    log("helper closed: asked by the installer or uninstaller")
    os._exit(0)


def stub_watchdog_loop() -> None:
    """When the real workspace dies, put the offline page back on :12345 and start RuXt again."""
    down = 0
    tries: list[float] = []
    gave_up = False
    while True:
        time.sleep(4)
        if _exiting:
            return
        try:
            if workspace_up():
                stop_workspace_stub()
                down = 0
                gave_up = False
                continue
            ensure_workspace_stub()
            # Wait for a second look, so an installer that is replacing RuXt isn't disturbed.
            down = down + 1 if _server_crashed() else 0
            if down < 2:
                continue
            down = 0
            now = time.monotonic()
            tries = [t for t in tries if now - t < CRASH_RESTART_WINDOW]
            if len(tries) >= CRASH_RESTART_TRIES:
                if not gave_up:
                    gave_up = True
                    add_event("bad", "RuXt keeps stopping. Press Start RuXt to try again")
                continue
            tries.append(now)
            log(f"dashboard ended by itself; starting it again ({len(tries)}/{CRASH_RESTART_TRIES})")
            add_event("warn", "RuXt stopped by itself. Starting it again")
            start_workspace(after_crash=True)
        except Exception as e:
            log(f"stub watchdog: {e}")


def _helper_status_up() -> bool:
    """True when another helper already answers /status on HELPER_PORT."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{HELPER_PORT}/status", timeout=1.2) as resp:
            if not (200 <= getattr(resp, "status", 200) < 300):
                return False
            data = json.loads(resp.read().decode("utf-8"))
            return bool(isinstance(data, dict) and data.get("helper"))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError):
        return False


def main() -> int:
    # Second spawn during install / login should exit quietly (no extra watchdog).
    if _helper_status_up():
        log(f"helper already listening on 127.0.0.1:{HELPER_PORT}; exiting")
        return 0
    # Avoid binding publicly
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", HELPER_PORT), HelperHandler)
    except OSError as e:
        if _helper_status_up():
            log(f"bind failed but helper is up: {e}")
            return 0
        log(f"bind failed: {e}")
        print(f"RuXt helper could not bind 127.0.0.1:{HELPER_PORT}: {e}", file=sys.stderr)
        return 1
    log(f"helper listening on 127.0.0.1:{HELPER_PORT} workspace={workspace_root()}")
    print(
        f"RuXt helper -> http://127.0.0.1:{HELPER_PORT}/ (offline UI)  status: /status",
        flush=True,
    )
    # Always park an offline page on the workspace port until the real server binds it.
    # Browsers only show ERR_CONNECTION_REFUSED when nothing listens — this prevents that.
    ensure_workspace_stub()
    threading.Thread(
        target=maybe_autostart_workspace,
        name="ruxt-workspace-autostart",
        daemon=True,
    ).start()
    threading.Thread(target=monitor_loop, name="ruxt-control-monitor", daemon=True).start()
    threading.Thread(
        target=stub_watchdog_loop,
        name="ruxt-workspace-stub-watchdog",
        daemon=True,
    ).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        stop_workspace_stub()
        httpd.server_close()
    return 0


if __name__ == "__main__":
    # Ensure we can import nothing from runtime; keep helper standalone.
    if "--workspace-stub" in sys.argv:
        raise SystemExit(run_workspace_stub_forever())
    if "--backup-to" in sys.argv:
        backup_file = Path(sys.argv[sys.argv.index("--backup-to") + 1])
        backup_file.parent.mkdir(parents=True, exist_ok=True)
        write_backup(backup_file)
        raise SystemExit(0)
    raise SystemExit(main())
