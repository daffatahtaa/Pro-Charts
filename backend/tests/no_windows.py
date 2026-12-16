"""Block user32 in test processes: no test may ever reach a real terminal window."""
import ctypes
import os

if os.name == "nt":
    _real = ctypes.windll

    class _NoUser32:
        def __getattr__(self, name: str):
            if name == "user32":
                raise RuntimeError("tests must not touch real windows")
            return getattr(_real, name)

    ctypes.windll = _NoUser32()
