from __future__ import annotations

import subprocess
import sys

import pytest

from uvpython_service import host_platform
from uvpython_service.subprocess_options import hidden_window_options, text_subprocess_options

CREATE_NO_WINDOW = 0x08000000


def test_posix_options_decode_utf8_without_creation_flags(monkeypatch):
    monkeypatch.setattr(host_platform, "is_windows", lambda: False)
    assert text_subprocess_options() == {"encoding": "utf-8", "errors": "replace"}
    assert hidden_window_options() == {}


def test_windows_options_hide_console(monkeypatch):
    monkeypatch.setattr(host_platform, "is_windows", lambda: True)
    assert text_subprocess_options() == {"encoding": "utf-8", "errors": "replace", "creationflags": CREATE_NO_WINDOW}
    assert hidden_window_options() == {"creationflags": CREATE_NO_WINDOW}


@pytest.mark.parametrize(("payload", "expected"), [("'画布 ✓'.encode('utf-8')", "画布 ✓"), ("b'ok\\xff'", "ok\ufffd")])
def test_text_options_decode_child_output_as_utf8(payload, expected):
    script = f"import sys; sys.stdout.buffer.write({payload})"
    completed = subprocess.run([sys.executable, "-c", script], capture_output=True, check=True, **text_subprocess_options())
    assert completed.stdout == expected
