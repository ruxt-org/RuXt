#!/usr/bin/env python3
"""Register RuXt helper to start at user login (macOS / Linux / Windows)."""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import textwrap
from pathlib import Path


def ruxt_home() -> Path:
    raw = (os.environ.get("RUXT_HOME") or "").strip()
    if raw:
        return Path(raw).expanduser()
    if sys.platform == "win32":
        return Path(os.environ.get("USERPROFILE") or Path.home()) / "RuXt"
    return Path.home() / "RuXt"


def workspace_root(explicit: str = "") -> Path:
    if explicit:
        return Path(explicit).expanduser().resolve()
    env = (os.environ.get("RUXT_WORKSPACE_ROOT") or "").strip()
    if env:
        return Path(env).expanduser().resolve()
    home = ruxt_home()
    ws = home / "workspace"
    if (ws / "helper" / "ruxt_helper.py").is_file():
        return ws.resolve()
    here = Path(__file__).resolve().parent.parent
    return here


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
    """Prefer RuXt venv / Python 3.10+ — avoid registering Apple CLT 3.9 as the helper."""
    home = ruxt_home()
    candidates: list[Path] = []
    if sys.platform == "win32":
        candidates.extend(
            [
                home / ".venv" / "Scripts" / "pythonw.exe",
                home / ".venv" / "Scripts" / "python.exe",
                ws / ".venv" / "Scripts" / "pythonw.exe",
                ws / ".venv" / "Scripts" / "python.exe",
            ]
        )
    else:
        candidates.extend([home / ".venv" / "bin" / "python", ws / ".venv" / "bin" / "python"])
        import shutil

        for name in ("python3.13", "python3.12", "python3.11", "python3.10", "python3"):
            found = shutil.which(name)
            if found:
                candidates.append(Path(found))
    for c in candidates:
        if c.is_file() and _python_is_310_plus(c):
            return c
    if _python_is_310_plus(Path(sys.executable)):
        return Path(sys.executable)
    return Path(sys.executable)


def helper_script(ws: Path) -> Path:
    return (ws / "helper" / "ruxt_helper.py").resolve()


def _run(cmd: list[str], *, check: bool = False) -> subprocess.CompletedProcess:
    kwargs: dict = {"capture_output": True, "text": True, "check": check}
    if sys.platform == "win32":
        # Avoid console flashes when called from pythonw (helper repair / future paths).
        kwargs["creationflags"] = 0x08000000  # CREATE_NO_WINDOW
    return subprocess.run(cmd, **kwargs)


def _macos_helper_path() -> str:
    home = Path.home()
    parts = [
        str(ruxt_home() / ".node" / "bin"),
        str(home / ".local" / "bin"),
        str(home / ".cursor" / "bin"),
        "/opt/homebrew/bin",
        "/opt/homebrew/sbin",
        "/usr/local/bin",
        "/usr/local/sbin",
        "/usr/bin",
        "/bin",
        "/usr/sbin",
        "/sbin",
    ]
    existing = [p for p in parts if Path(p).is_dir() or p.startswith("/usr") or p.startswith("/bin")]
    # Keep standard system dirs even if Path check is odd on some hosts
    ordered: list[str] = []
    for p in parts:
        if p not in ordered:
            ordered.append(p)
    return ":".join(ordered)


def install_macos(ws: Path, py: Path, helper: Path) -> Path:
    agents = Path.home() / "Library" / "LaunchAgents"
    agents.mkdir(parents=True, exist_ok=True)
    plist = agents / "org.ruxt.helper.plist"
    label = "org.ruxt.helper"
    log_dir = Path.home() / "Library" / "Logs" / "RuXt"
    log_dir.mkdir(parents=True, exist_ok=True)
    path_env = _macos_helper_path()
    body = textwrap.dedent(
        f"""\
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
        <plist version="1.0">
        <dict>
          <key>Label</key>
          <string>{label}</string>
          <key>ProgramArguments</key>
          <array>
            <string>{py}</string>
            <string>{helper}</string>
          </array>
          <key>WorkingDirectory</key>
          <string>{ws}</string>
          <key>RunAtLoad</key>
          <true/>
          <key>KeepAlive</key>
          <true/>
          <key>EnvironmentVariables</key>
          <dict>
            <key>RUXT_HOME</key>
            <string>{ruxt_home()}</string>
            <key>RUXT_WORKSPACE_ROOT</key>
            <string>{ws}</string>
            <key>RUXT_WORKSPACE_PORT</key>
            <string>{os.environ.get("RUXT_WORKSPACE_PORT") or "12345"}</string>
            <key>RUXT_HELPER_PORT</key>
            <string>{os.environ.get("RUXT_HELPER_PORT") or "54321"}</string>
            <key>PATH</key>
            <string>{path_env}</string>
          </dict>
          <key>StandardOutPath</key>
          <string>{log_dir / "helper-stdout.log"}</string>
          <key>StandardErrorPath</key>
          <string>{log_dir / "helper-stderr.log"}</string>
        </dict>
        </plist>
        """
    )
    plist.write_text(body, encoding="utf-8")
    uid = os.getuid()
    # unload if present, then bootstrap
    _run(["launchctl", "bootout", f"gui/{uid}/{label}"])
    _run(["launchctl", "unload", str(plist)])
    r = _run(["launchctl", "bootstrap", f"gui/{uid}", str(plist)])
    if r.returncode != 0:
        r2 = _run(["launchctl", "load", "-w", str(plist)])
        if r2.returncode != 0:
            raise RuntimeError(
                (r.stderr or r.stdout or r2.stderr or "launchctl failed").strip()
            )
    _run(["launchctl", "kickstart", "-k", f"gui/{uid}/{label}"])
    return plist


def uninstall_macos() -> None:
    label = "org.ruxt.helper"
    plist = Path.home() / "Library" / "LaunchAgents" / f"{label}.plist"
    uid = os.getuid()
    _run(["launchctl", "bootout", f"gui/{uid}/{label}"])
    _run(["launchctl", "unload", "-w", str(plist)])
    if plist.is_file():
        plist.unlink()


def install_linux(ws: Path, py: Path, helper: Path) -> Path:
    unit_dir = Path.home() / ".config" / "systemd" / "user"
    unit_dir.mkdir(parents=True, exist_ok=True)
    unit = unit_dir / "ruxt-helper.service"
    port = os.environ.get("RUXT_WORKSPACE_PORT") or "12345"
    hport = os.environ.get("RUXT_HELPER_PORT") or "54321"
    body = textwrap.dedent(
        f"""\
        [Unit]
        Description=RuXt workspace helper (PWA start/stop)
        After=default.target

        [Service]
        Type=simple
        ExecStart={py} {helper}
        WorkingDirectory={ws}
        Restart=on-failure
        RestartSec=2
        Environment=RUXT_HOME={ruxt_home()}
        Environment=RUXT_WORKSPACE_ROOT={ws}
        Environment=RUXT_WORKSPACE_PORT={port}
        Environment=RUXT_HELPER_PORT={hport}
        Environment=PATH={ruxt_home() / ".node" / "bin"}:/usr/local/bin:/usr/bin:/bin

        [Install]
        WantedBy=default.target
        """
    )
    unit.write_text(body, encoding="utf-8")
    _run(["systemctl", "--user", "daemon-reload"])
    r = _run(["systemctl", "--user", "enable", "--now", "ruxt-helper.service"])
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout or "systemctl failed").strip())
    return unit


def uninstall_linux() -> None:
    _run(["systemctl", "--user", "disable", "--now", "ruxt-helper.service"])
    unit = Path.home() / ".config" / "systemd" / "user" / "ruxt-helper.service"
    if unit.is_file():
        unit.unlink()
    _run(["systemctl", "--user", "daemon-reload"])


def _windows_start_file(ws: Path, exe: str, helper: Path, port: str, hport: str) -> str:
    """A plain command file that starts the helper and closes. Anyone can open it in Notepad and read it."""
    def q(text: object) -> str:
        return str(text).replace("%", "%%")

    return "\r\n".join([
        "@echo off",
        "rem Starts RuXt when you sign in to Windows. Turn it off in Task Manager > Startup apps.",
        "chcp 65001 >nul",
        f'set "RUXT_HOME={q(ruxt_home())}"',
        f'set "RUXT_WORKSPACE_ROOT={q(ws)}"',
        f'set "RUXT_WORKSPACE_PORT={port}"',
        f'set "RUXT_HELPER_PORT={hport}"',
        f'if exist "{q(helper)}" start "RuXt" /d "{q(ws)}" "{q(exe)}" "{q(helper)}"',
        "",
    ])


def _windows_open_start_file(target: Path, hport: str) -> bool:
    """Open the start file the way a double-click does. Windows then runs RuXt by itself, so it
    stays open when the program that ran the installer (an AI tool, for example) closes."""
    import socket
    import time

    try:
        subprocess.run(["explorer.exe", str(target)], timeout=15, check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return False
    for _ in range(40):
        try:
            with socket.create_connection(("127.0.0.1", int(hport)), timeout=0.5):
                return True
        except OSError:
            time.sleep(0.5)
    return False


def _windows_spawn_helper(ws: Path, exe: str, helper: Path, port: str, hport: str) -> None:
    # CREATE_NO_WINDOW avoids a console; DETACHED_PROCESS can hit Access Denied on some hosts.
    create_no_window = 0x08000000
    subprocess.Popen(
        [exe, str(helper)],
        cwd=str(ws),
        env={
            **os.environ,
            "RUXT_HOME": str(ruxt_home()),
            "RUXT_WORKSPACE_ROOT": str(ws),
            "RUXT_WORKSPACE_PORT": port,
            "RUXT_HELPER_PORT": hport,
        },
        creationflags=create_no_window,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
    )


def install_windows(ws: Path, py: Path, helper: Path) -> str:
    task = "RuXtHelper"
    # Prefer pythonw to avoid console window
    exe = str(py)
    if exe.lower().endswith("python.exe"):
        cand = Path(exe).with_name("pythonw.exe")
        if cand.is_file():
            exe = str(cand)
    port = os.environ.get("RUXT_WORKSPACE_PORT") or "12345"
    hport = os.environ.get("RUXT_HELPER_PORT") or "54321"
    logs = ruxt_home() / "logs"
    appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
    startup = Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup"
    startup.mkdir(parents=True, exist_ok=True)
    # Older versions used a hidden script or a scheduled task. Keep one way only, or RuXt starts twice.
    for legacy in (startup / "RuXtHelper.vbs", logs / "start-helper.vbs", logs / "start-helper.cmd"):
        try:
            legacy.unlink(missing_ok=True)
        except OSError:
            pass
    _run(["schtasks", "/Delete", "/TN", task, "/F"])
    target = startup / "RuXtHelper.cmd"
    target.write_bytes(_windows_start_file(ws, exe, helper, port, hport).encode("utf-8"))

    # Start now too, without waiting for the next sign-in.
    if os.environ.get("RUXT_START_ALONE") == "1" and _windows_open_start_file(target, hport):
        return str(target)
    _windows_spawn_helper(ws, exe, helper, port, hport)
    return str(target)


def uninstall_windows() -> None:
    _run(["schtasks", "/Delete", "/TN", "RuXtHelper", "/F"])
    appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
    startup = Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup"
    logs = ruxt_home() / "logs"
    for path in (
        startup / "RuXtHelper.cmd",
        startup / "RuXtHelper.vbs",
        logs / "start-helper.cmd",
        logs / "start-helper.vbs",
    ):
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


def start_helper_now(ws: Path, py: Path, helper: Path) -> None:
    """Ensure helper is listening even if supervisor start is slow."""
    import urllib.request

    port = int(os.environ.get("RUXT_HELPER_PORT") or "54321")
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/status", timeout=1) as resp:
            if 200 <= getattr(resp, "status", 200) < 300:
                return
    except Exception:
        pass
    env = {
        **os.environ,
        "RUXT_HOME": str(ruxt_home()),
        "RUXT_WORKSPACE_ROOT": str(ws),
        "RUXT_WORKSPACE_PORT": os.environ.get("RUXT_WORKSPACE_PORT") or "12345",
        "RUXT_HELPER_PORT": str(port),
    }
    kwargs: dict = {"cwd": str(ws), "env": env}
    if sys.platform == "win32":
        exe = str(py)
        if exe.lower().endswith("python.exe"):
            cand = Path(exe).with_name("pythonw.exe")
            if cand.is_file():
                exe = str(cand)
        _windows_spawn_helper(
            ws,
            exe,
            helper,
            env["RUXT_WORKSPACE_PORT"],
            env["RUXT_HELPER_PORT"],
        )
        return
    kwargs["start_new_session"] = True
    kwargs["stdout"] = subprocess.DEVNULL
    kwargs["stderr"] = subprocess.DEVNULL
    subprocess.Popen([str(py), str(helper)], **kwargs)


def install(workspace: str = "") -> dict:
    ws = workspace_root(workspace)
    helper = helper_script(ws)
    if not helper.is_file():
        raise FileNotFoundError(f"Missing helper script: {helper}")
    py = venv_python(ws)
    if sys.platform == "darwin":
        target = str(install_macos(ws, py, helper))
        kind = "launchagent"
    elif sys.platform == "win32":
        target = install_windows(ws, py, helper)
        kind = "startup"
    else:
        target = str(install_linux(ws, py, helper))
        kind = "systemd-user"
    start_helper_now(ws, py, helper)
    return {
        "ok": True,
        "kind": kind,
        "target": target,
        "workspace": str(ws),
        "python": str(py),
        "helper": str(helper),
    }


def uninstall() -> dict:
    if sys.platform == "darwin":
        uninstall_macos()
        kind = "launchagent"
    elif sys.platform == "win32":
        uninstall_windows()
        kind = "startup"
    else:
        uninstall_linux()
        kind = "systemd-user"
    return {"ok": True, "kind": kind}


def main() -> int:
    ap = argparse.ArgumentParser(description="Install or remove RuXt helper autostart")
    ap.add_argument("action", choices=("install", "uninstall"))
    ap.add_argument("--workspace", default="", help="Workspace root containing helper/")
    args = ap.parse_args()
    try:
        if args.action == "install":
            result = install(args.workspace)
        else:
            result = uninstall()
        print(result)
        return 0
    except Exception as e:
        print({"ok": False, "error": str(e)}, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
