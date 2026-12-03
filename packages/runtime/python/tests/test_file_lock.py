from __future__ import annotations

import errno
import sys
import threading
from pathlib import Path
from types import SimpleNamespace

import pytest

from uvpython_service import file_lock, host_platform
from uvpython_service.file_lock import exclusive_file_lock


def test_second_handle_waits_until_first_releases(tmp_path: Path):
    path = tmp_path / "job.lock"
    first_acquired = threading.Event()
    release_first = threading.Event()
    second_acquired = threading.Event()
    events: list[str] = []

    def hold_first() -> None:
        with path.open("a+b") as handle, exclusive_file_lock(handle):
            events.append("first-acquired")
            first_acquired.set()
            release_first.wait(5)
            events.append("first-released")

    def take_second() -> None:
        first_acquired.wait(5)
        with path.open("a+b") as handle, exclusive_file_lock(handle):
            events.append("second-acquired")
            second_acquired.set()

    first = threading.Thread(target=hold_first)
    second = threading.Thread(target=take_second)
    first.start()
    second.start()
    assert first_acquired.wait(5)
    assert not second_acquired.wait(0.3)
    release_first.set()
    first.join(5)
    second.join(5)
    assert events == ["first-acquired", "first-released", "second-acquired"]


def test_lock_can_be_reacquired_after_release(tmp_path: Path):
    path = tmp_path / "job.lock"
    for _ in range(2):
        with path.open("a+b") as handle, exclusive_file_lock(handle):
            pass


def test_windows_lock_retries_contention_and_unlocks(monkeypatch, tmp_path: Path):
    calls: list[tuple[int, int]] = []
    failures = [OSError(errno.EACCES, "locked"), OSError(errno.EDEADLK, "deadlock")]

    def locking(fileno: int, mode: int, length: int) -> None:
        calls.append((mode, length))
        if mode == fake_msvcrt.LK_NBLCK and failures:
            raise failures.pop(0)

    fake_msvcrt = SimpleNamespace(LK_NBLCK=2, LK_UNLCK=0, locking=locking)
    monkeypatch.setitem(sys.modules, "msvcrt", fake_msvcrt)
    monkeypatch.setattr(host_platform, "is_windows", lambda: True)
    monkeypatch.setattr(file_lock.time, "sleep", lambda _: None)
    with (tmp_path / "job.lock").open("a+b") as handle:
        handle.write(b"x")
        with exclusive_file_lock(handle):
            assert handle.tell() == 0
            calls.append((-1, -1))
    assert calls == [(2, 1), (2, 1), (2, 1), (-1, -1), (0, 1)]


def test_windows_lock_raises_unexpected_errors(monkeypatch, tmp_path: Path):
    def locking(fileno: int, mode: int, length: int) -> None:
        raise OSError(errno.EBADF, "bad descriptor")

    monkeypatch.setitem(sys.modules, "msvcrt", SimpleNamespace(LK_NBLCK=2, LK_UNLCK=0, locking=locking))
    monkeypatch.setattr(host_platform, "is_windows", lambda: True)
    with (tmp_path / "job.lock").open("a+b") as handle:
        with pytest.raises(OSError):
            with exclusive_file_lock(handle):
                pass
