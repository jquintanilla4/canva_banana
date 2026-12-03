from __future__ import annotations

import errno
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import IO

from uvpython_service import host_platform

_WINDOWS_RETRY_SECONDS = 0.05
_WINDOWS_CONTENDED_ERRNOS = frozenset({errno.EACCES, errno.EDEADLK})


@contextmanager
def exclusive_file_lock(handle: IO[bytes]) -> Iterator[None]:
    if host_platform.is_windows():
        with _windows_lock(handle):
            yield
    else:
        with _posix_lock(handle):
            yield


@contextmanager
def _posix_lock(handle: IO[bytes]) -> Iterator[None]:
    import fcntl

    fcntl.flock(handle, fcntl.LOCK_EX)
    try:
        yield
    finally:
        fcntl.flock(handle, fcntl.LOCK_UN)


@contextmanager
def _windows_lock(handle: IO[bytes]) -> Iterator[None]:
    import msvcrt

    while not _try_windows_lock(handle):
        time.sleep(_WINDOWS_RETRY_SECONDS)
    try:
        yield
    finally:
        handle.seek(0)
        msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)


def _try_windows_lock(handle: IO[bytes]) -> bool:
    import msvcrt

    handle.seek(0)
    try:
        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError as error:
        if error.errno in _WINDOWS_CONTENDED_ERRNOS:
            return False
        raise
    return True
