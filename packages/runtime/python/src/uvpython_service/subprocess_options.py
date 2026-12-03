from __future__ import annotations

from typing import NotRequired, TypedDict

from uvpython_service import host_platform

_CREATE_NO_WINDOW = 0x08000000


class HiddenWindowOptions(TypedDict, total=False):
    creationflags: int


class TextSubprocessOptions(TypedDict):
    encoding: str
    errors: str
    creationflags: NotRequired[int]


def hidden_window_options() -> HiddenWindowOptions:
    if host_platform.is_windows():
        return {"creationflags": _CREATE_NO_WINDOW}
    return {}


def text_subprocess_options() -> TextSubprocessOptions:
    return {"encoding": "utf-8", "errors": "replace", **hidden_window_options()}
