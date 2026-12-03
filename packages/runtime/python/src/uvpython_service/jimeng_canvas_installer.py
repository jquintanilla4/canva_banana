from __future__ import annotations

import os
import subprocess
from collections.abc import Mapping
from contextlib import suppress
from pathlib import Path, PureWindowsPath
from uuid import uuid4

from uvpython_service import host_platform
from uvpython_service.subprocess_options import hidden_window_options

POSIX_INSTALL_URL = "https://jimeng.jianying.com/canvas-cli/install.sh"
WINDOWS_INSTALL_URL = "https://jimeng.jianying.com/canvas-cli/install.ps1"
INSTALL_TIMEOUT_SECONDS = 300
_UTF8_BOM = b"\xef\xbb\xbf"
_DEFAULT_SYSTEM_ROOT = "C:\\Windows"


def installer_url() -> str:
    return WINDOWS_INSTALL_URL if host_platform.is_windows() else POSIX_INSTALL_URL


def run_installer(installer_bytes: bytes, cwd: Path, env: Mapping[str, str]) -> subprocess.CompletedProcess[bytes]:
    if host_platform.is_windows():
        return _run_powershell_installer(installer_bytes, cwd, env)
    return subprocess.run(
        ["bash"], input=installer_bytes, cwd=cwd, env=env,
        capture_output=True, timeout=INSTALL_TIMEOUT_SECONDS, check=False,
    )


def windows_powershell_executable() -> str:
    system_root = os.environ.get("SystemRoot", "").strip() or _DEFAULT_SYSTEM_ROOT
    return str(PureWindowsPath(system_root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"))


def powershell_installer_command(script_path: Path) -> list[str]:
    return [
        windows_powershell_executable(), "-NoProfile", "-NonInteractive",
        "-ExecutionPolicy", "Bypass", "-File", str(script_path),
    ]


def _run_powershell_installer(installer_bytes: bytes, cwd: Path, env: Mapping[str, str]) -> subprocess.CompletedProcess[bytes]:
    script_path = cwd / f".dreamina-canvas-install-{uuid4().hex}.ps1"
    try:
        with script_path.open("xb") as script:
            script.write(_with_utf8_bom(installer_bytes))
        return subprocess.run(
            powershell_installer_command(script_path), cwd=cwd, env=env,
            stdin=subprocess.DEVNULL, capture_output=True,
            timeout=INSTALL_TIMEOUT_SECONDS, check=False, **hidden_window_options(),
        )
    finally:
        with suppress(OSError):
            script_path.unlink(missing_ok=True)


def _with_utf8_bom(script: bytes) -> bytes:
    if script.startswith(_UTF8_BOM) or not _is_utf8(script):
        return script
    return _UTF8_BOM + script


def _is_utf8(script: bytes) -> bool:
    try:
        script.decode("utf-8")
    except UnicodeDecodeError:
        return False
    return True
