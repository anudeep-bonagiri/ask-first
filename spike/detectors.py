"""The spike and the local host use the same detector code as the Space: ../space/detectors.py."""
import importlib.util
import os

_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "space", "detectors.py")
_spec = importlib.util.spec_from_file_location("space_detectors", _path)
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
ALL, THRESHOLD, Loaded = _mod.ALL, _mod.THRESHOLD, _mod.Loaded
