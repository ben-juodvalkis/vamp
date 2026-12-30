"""RackMacroSwitchesComponent — the ``macro_switches`` row (ADR-590). The
labels are Live 13.0b32's own, read off the rig on 2026-12-30: a button macro
says Off at 63 and On at 63.5, a knob a percentage."""

from __future__ import annotations

import json

from components.PropertyComponent import PropertyComponent, V3_PROPERTY_VALUE_ADDRESS
from components.RackMacroSwitchesComponent import RackMacroSwitchesComponent
from tests.test_lom_listeners import StubSong, StubTrack
from tests.test_rack_chain_names_component import _Listeners


def button(v):
    return "Off" if v < 63.5 else "On"


def percent(v):
    return "%.1f %%" % (v / 1.27)


def _listenable(*attrs):
    def make(attr, op):
        return lambda self, cb: getattr(self, "_" + op)(attr, cb)
    return {"%s_%s_listener" % (op, a): make(a, op) for a in attrs for op in ("add", "remove")}


StubParam = type("StubParam", (_Listeners,), _listenable("display_value", "name"))
StubRack = type("StubRack", (_Listeners,), _listenable("macros_mapped", "visible_macro_count"))


def _param(original_name, label):
    p = StubParam()
    p.original_name = p.name = original_name
    p.str_for_value = label
    return p


def _setup(labels, visible=None, before=()):
    emits, scheduled = [], []
    rack = StubRack()
    rack.class_name = "AudioEffectGroupDevice"
    rack.name = "Rack"
    rack.visible_macro_count = visible or len(labels)
    rack.parameters = [_param(n, button) for n in ("Device On",) + tuple(before)]
    rack.parameters += [_param("Macro %d" % (i + 1), fn) for i, fn in enumerate(labels)]
    provider = RackMacroSwitchesComponent(
        emit=lambda a, args: emits.append((a, args)),
        schedule_delayed=lambda ms, fn: scheduled.append(fn),
    )
    comp = PropertyComponent(
        song=StubSong(tracks=[StubTrack(tid=301, devices=[rack])]),
        emit=lambda a, args: emits.append((a, args)),
        computed_providers={"rack_macro_switches": provider},
    )
    comp.handle_subscribe(["tracks/0/devices/0", "macro_switches"], ("127.0.0.1", 0))
    return rack, comp, emits, scheduled


def _rows(emits):
    return [json.loads(a[2]) for addr, a in emits if addr == V3_PROPERTY_VALUE_ADDRESS]


def _run(scheduled):
    while scheduled:
        scheduled.pop(0)()


def test_a_button_macro_is_a_switch_and_a_knob_is_not():
    _, _, emits, _ = _setup([button, percent])
    assert _rows(emits) == [{"1": ["Off", "On"]}]


def test_three_states_constant_or_back_and_forth_labels_are_no_switch():
    three = lambda v: "abc"[min(2, int(v // 43))]  # noqa: E731
    pulse = lambda v: "On" if 60 < v < 70 or v == 127 else "Off"  # noqa: E731
    _, _, emits, _ = _setup([three, lambda v: "Off", pulse])
    assert _rows(emits) == [{}]


def test_macros_are_numbered_by_name_and_hidden_ones_left_out():
    _, _, emits, _ = _setup([percent, button, button], visible=2, before=("Low-Mid Crossover", "Mid-High Crossover"))
    assert _rows(emits) == [{"2": ["Off", "On"]}]


def test_turning_a_knob_into_a_button_is_sent_once_and_a_drag_is_not():
    rack, _, emits, scheduled = _setup([percent])
    macro = rack.parameters[1]
    for _ in range(5):
        macro.fire("display_value")
    assert len(scheduled) == 1
    _run(scheduled)
    assert len(_rows(emits)) == 1
    macro.str_for_value = button
    macro.fire("display_value")
    _run(scheduled)
    assert _rows(emits) == [{}, {"1": ["Off", "On"]}]


def test_a_macro_added_in_live_is_followed_and_unsubscribe_lets_go():
    rack, comp, emits, scheduled = _setup([percent, percent], visible=1)
    rack.visible_macro_count = 2
    rack.fire("visible_macro_count")
    _run(scheduled)
    second = rack.parameters[2]
    assert second.count("display_value") == 1
    second.fire("display_value")
    comp.handle_unsubscribe(["tracks/0/devices/0", "macro_switches"], ("127.0.0.1", 0))
    second.str_for_value = button
    _run(scheduled)
    assert len(_rows(emits)) == 1
    assert [t.count("display_value") for t in rack.parameters] == [0, 0, 0]
    assert rack.count("visible_macro_count") == 0
