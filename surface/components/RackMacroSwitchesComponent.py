"""RackMacroSwitchesComponent — which of a rack's macros are switches (ADR-590).

The computed ``macro_switches`` row on an Audio, Instrument or MIDI Effect
Rack: a read-only JSON object, macro number to the two labels Live gives it,
``{"1": ["Off", "On"]}``. The interface draws those macros as buttons.

Live 13 can show a macro as a button, and saves that as ``MacroAppearance``,
but nothing on the Python API says so (13.0b32). Its labels do: a button
macro reads "Off" up to 63 and "On" from 63.5, where a knob reads a
percentage or its target's units. So a macro is a switch when its label
takes exactly two values over its travel, with one change between them. That
also takes a knob mapped to an on/off control alone, which is a switch in
all but its drawing, and does not depend on Live's language.

No listener is known to fire when the appearance itself changes, so every
listener that might is held (each macro's ``display_value`` and ``name``, the
rack's mapping and macro count) and a fire re-reads the labels, at most once
per ``RESYNC_DELAY_MS``; the row is sent only when it differs. A fresh
subscription always reads anew.
"""

import json
import logging
import re
from typing import Callable, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

PROVIDER_NAME = "rack_macro_switches"
MACRO_SWITCHES_PROPERTY = "macro_switches"
RACK_CLASS_NAMES = ("AudioEffectGroupDevice", "InstrumentGroupDevice", "MidiEffectGroupDevice")
V3_PROPERTY_VALUE_ADDRESS = "/looping/v3/property/value"
#: A drag fires ``display_value`` at frame rate; the labels need no such hurry.
RESYNC_DELAY_MS = 250
#: Where a macro's label is asked for. 63 and 64 straddle a button's step.
SAMPLES = (0, 32, 63, 64, 96, 127)

_MACRO_NAME = re.compile(r"^Macro (\d+)$")


def _macros(device) -> List[Tuple[int, object]]:
    """``(macro number, parameter)`` for the macros Live shows.

    By original name: a Multiband Rack's crossovers come before its macros.
    """
    try:
        visible = int(device.visible_macro_count)
    except Exception:
        visible = 16
    found = []
    try:
        for param in device.parameters:
            match = _MACRO_NAME.match(str(param.original_name))
            if match and int(match.group(1)) <= visible:
                found.append((int(match.group(1)), param))
    except Exception as e:
        logger.debug("RackMacroSwitchesComponent: read parameters raised: %s", e)
    return found


def switch_labels(param) -> Optional[List[str]]:
    """The labels of a two-state macro's low and high end, else ``None``."""
    try:
        first = str(param.str_for_value(SAMPLES[0]))
        last = str(param.str_for_value(SAMPLES[-1]))
        if first == last:
            return None
        changed = False
        for value in SAMPLES[1:-1]:
            label = str(param.str_for_value(value))
            if label == last:
                changed = True
            elif label != first or changed:
                return None
        return [first, last]
    except Exception as e:
        logger.debug("RackMacroSwitchesComponent: str_for_value raised: %s", e)
        return None


def macro_switches_json(device) -> str:
    switches = {}
    for number, param in _macros(device):
        labels = switch_labels(param)
        if labels is not None:
            switches[str(number)] = labels
    return json.dumps(switches)


class _RackState:
    __slots__ = ("device", "listeners", "pending", "sent")

    def __init__(self, device) -> None:
        self.device = device
        # (LOM object, attribute, callback) for every attached listener.
        self.listeners: List[Tuple[object, str, Callable[[], None]]] = []
        self.pending = False
        self.sent: Optional[str] = None


class RackMacroSwitchesComponent:
    """Provider behind ``macro_switches``: subscribe / read / write /
    unsubscribe / disconnect, the shape ``PropertyComponent`` calls."""

    def __init__(
        self,
        emit: Callable[[str, tuple], None],
        schedule_delayed: Optional[Callable[[int, Callable[[], None]], None]] = None,
    ) -> None:
        self._emit = emit
        self._schedule_delayed = schedule_delayed
        self._states: Dict[str, _RackState] = {}
        self._disconnected = False

    # --- provider API -------------------------------------------------------

    def subscribe(self, device, device_path: str, function: str) -> None:
        if self._disconnected or function != MACRO_SWITCHES_PROPERTY:
            return
        self.release(device_path)
        st = _RackState(device)
        self._states[device_path] = st
        self._attach(st, device_path)

    def unsubscribe(self, device_path: str, function: str) -> None:
        if function == MACRO_SWITCHES_PROPERTY:
            self.release(device_path)

    def release(self, device_path: str) -> None:
        st = self._states.pop(device_path, None)
        if st is not None:
            self._detach(st)

    def read(self, device, device_path: str, function: str):
        if self._disconnected or function != MACRO_SWITCHES_PROPERTY:
            return None
        value = macro_switches_json(device)
        st = self._states.get(device_path)
        if st is not None:
            st.sent = value
        return value

    def write(self, device, device_path: str, function: str, value):
        return False, None, "%s is read-only" % MACRO_SWITCHES_PROPERTY

    def disconnect(self) -> None:
        if self._disconnected:
            return
        self._disconnected = True
        for st in list(self._states.values()):
            self._detach(st)
        self._states.clear()

    # --- listeners ----------------------------------------------------------

    def _attach(self, st: _RackState, device_path: str) -> None:
        cb = lambda: self._on_change(device_path, st)  # noqa: E731
        self._add(st, st.device, "macros_mapped", cb)
        self._add(st, st.device, "visible_macro_count", cb)
        for _number, param in _macros(st.device):
            self._add(st, param, "display_value", cb)
            self._add(st, param, "name", cb)

    @staticmethod
    def _add(st: _RackState, target, attr: str, cb) -> None:
        try:
            getattr(target, "add_%s_listener" % attr)(cb)
        except Exception as e:
            logger.debug("RackMacroSwitchesComponent: add_%s_listener failed: %s", attr, e)
            return
        st.listeners.append((target, attr, cb))

    @staticmethod
    def _detach(st: _RackState) -> None:
        for target, attr, cb in st.listeners:
            try:
                getattr(target, "remove_%s_listener" % attr)(cb)
            except Exception as e:
                logger.debug("RackMacroSwitchesComponent: remove_%s_listener failed: %s", attr, e)
        st.listeners = []

    def _on_change(self, device_path: str, st: _RackState) -> None:
        if self._disconnected or st.pending or self._states.get(device_path) is not st:
            return
        if self._schedule_delayed is None:
            self._resync(device_path, st)
            return
        st.pending = True
        self._schedule_delayed(RESYNC_DELAY_MS, lambda: self._resync(device_path, st))

    def _resync(self, device_path: str, st: _RackState) -> None:
        st.pending = False
        if self._disconnected or self._states.get(device_path) is not st:
            return
        # The macros shown may have changed; two listeners a macro plus the rack's.
        if len(st.listeners) != 2 + 2 * len(_macros(st.device)):
            self._detach(st)
            self._attach(st, device_path)
        value = macro_switches_json(st.device)
        if value == st.sent:
            return
        st.sent = value
        try:
            self._emit(V3_PROPERTY_VALUE_ADDRESS, (device_path, MACRO_SWITCHES_PROPERTY, value))
        except Exception as e:
            logger.warning("RackMacroSwitchesComponent: emit failed for %s: %s", device_path, e)
