"""Drum Synth pads in the Drum Rack's virtual macros (ADR-574, ADR-575).

The fake Drum Synth is built from the dump of the running Live's own
(``docs/reference/instruments/dumps/Drum_Synth.json``, the rig's `80s Drum
Synth Kit`, 2026-12-19), so every name and range here is Live's.
"""

from __future__ import annotations

import json

import pytest

from components.drum_synth_models import (
    SOUND_MAX,
    SOUND_TYPE_PARAM,
    SOUND_TYPES,
    SOUNDS,
    model_param_name,
    sound_index,
)
from components.DrumVirtualMacroComponent import (
    FUNCTIONS,
    MEMBERS_KEY,
    PROVIDER_NAME,
    DrumVirtualMacroComponent,
)
from components.drum_vm_functions import CENSUS_SPARSE_FUNCTIONS, V3_PROPERTY_VALUE_ADDRESS
from components.PropertyComponent import spec_for
from tests.support.lom_fakes import (
    DRUM_SYNTH_DUMP,
    drumcell,
    drumsynth,
    hand_edit,
    make_rack,
    pad,
    param,
)

PATH = "tracks/0/devices/0"

#: The kit controls: the seven parameters every Drum Synth shares, whatever
#: it plays.
KIT_FUNCTIONS = ("pitch", "decay", "gain", "tune", "color", "volMod", "timbreMod")

#: Places in ``SOUNDS`` the tests name.
KICK_90X, KICK_78, HAT_TR, HAT_DIGI, BONGO = 1, 2, 8, 9, 17


@pytest.fixture
def emits():
    return []


@pytest.fixture
def comp(emits):
    return DrumVirtualMacroComponent(emit=lambda a, args: emits.append((a, args)))


def dump_params():
    return {p["name"]: p for p in json.loads(DRUM_SYNTH_DUMP.read_text())["parameters"]}


def sound_name(i):
    t, m = SOUNDS[i]
    return SOUND_TYPES[t][2][m]


def labels(p):
    return [entry["label"] for entry in sorted(p["labels"], key=lambda e: e["value"])]


def synth(rack, note):
    return next(p for p in rack.drum_pads if p.note == note).chains[0].devices[0]


def kick_and_hat():
    """Pad 36 a Kick 90x (the dump as it is), pad 42 a HiHat TR."""
    return make_rack([
        pad(36, drumsynth()),
        pad(42, drumsynth({"Sound Type": 3, "HiHat Model": 0, "HiHat TR Attack": 0.3,
                           "HiHat TR Noise": 0.7, "HiHat TR Type": 1, "Transpose": -6.0,
                           "Decay": 0.5, "Tune": 0.75})),
    ])


def rows(emits):
    return {args[1]: args[2] for a, args in emits if a == V3_PROPERTY_VALUE_ADDRESS}


# --- the list is Live's -------------------------------------------------------


def test_the_sounds_are_the_types_and_models_live_lists():
    params = dump_params()
    assert [t[0] for t in SOUND_TYPES] == labels(params[SOUND_TYPE_PARAM])
    for label, chooser, models in SOUND_TYPES:
        assert params[chooser]["is_quantized"], chooser
        assert list(models) == labels(params[chooser]), label
        assert params[chooser]["max"] == len(models) - 1
    # No chooser of Live's is left out of the list.
    assert {n for n in params if n.endswith(" Model")} == {c for _l, c, _m in SOUND_TYPES}


def test_a_sound_is_one_number_for_a_type_and_its_model():
    assert len(SOUNDS) == 25 and SOUND_MAX == 24
    assert [sound_name(i) for i in (KICK_90X, KICK_78, HAT_TR, HAT_DIGI, BONGO, SOUND_MAX)] == [
        "Kick 90x", "Kick 78", "HiHat TR", "HiHat Digi", "Bongo", "Liquid",
    ]
    assert [sound_index(t, m) for t, m in SOUNDS] == list(range(25))
    # A type or model a later Live adds, or a value that is not a number.
    for pair in ((9, 0), (-1, 0), (0, 3), (2, 2), (None, 0), (0, "x"), (0, float("nan"))):
        assert sound_index(*pair) is None, pair
    assert model_param_name(0) == "Kick Model" and model_param_name(8) == "FX Model"
    assert all(model_param_name(bad) is None for bad in (9, -1, None, "x"))


def test_the_kit_wide_bindings_name_parameters_live_lists():
    params = dump_params()
    for fn in KIT_FUNCTIONS:
        (name,) = FUNCTIONS[fn].bindings["DrumSynth"]
        assert not params[name]["is_quantized"], fn
    assert (params["Transpose"]["min"], params["Transpose"]["max"]) == (-24, 24)


# --- the kit-wide controls ----------------------------------------------------


def test_a_drum_synth_kit_binds_the_kit_controls(comp):
    rack = kick_and_hat()
    census = json.loads(comp.read(rack, PATH, MEMBERS_KEY))
    assert census["padClasses"] == {"DrumSynth": 2}
    f = census["functions"]
    for fn in KIT_FUNCTIONS:
        assert f[fn] == {"members": 2, "held": 0}, fn
    # Nothing of a sampler's, and no filter: a Drum Synth has none.
    for fn in ("fx1", "attack", "start", "filterFreq", "filterRes"):
        assert f[fn] == {"members": 0, "held": 0}, fn
    # One pad's sound has no kit control, so the census does not count it.
    assert "sound" not in f


def test_other_kits_do_not_pay_for_the_drum_synth_rows(comp):
    rack = make_rack([pad(36, drumcell())])
    f = json.loads(comp.read(rack, PATH, MEMBERS_KEY))["functions"]
    assert not (set(f) & CENSUS_SPARSE_FUNCTIONS)


def test_a_kit_control_moves_every_pad_and_keeps_their_distance(comp):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    assert comp.read(rack, PATH, "tune") == pytest.approx(0.5)      # the first pad's
    comp.write(rack, PATH, "tune", 0.6)
    assert param(kick, "Tune").value == pytest.approx(0.6)
    assert param(hat, "Tune").value == pytest.approx(0.85)          # still +0.25
    comp.write(rack, PATH, "color", 0.9)
    assert param(kick, "Color").value == pytest.approx(0.9)
    comp.write(rack, PATH, "volMod", 0.25)
    assert param(kick, "Vol Mod Amt").value == pytest.approx(0.25)
    comp.write(rack, PATH, "timbreMod", 0.5)
    assert param(kick, "Timbre Mod Amt").value == pytest.approx(0.5)


def test_transpose_keeps_the_kits_tuning_and_stops_at_the_synths_own_range(comp):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    assert comp.read(rack, PATH, "pitch") == 3
    comp.write(rack, PATH, "pitch", 5)
    assert (param(kick, "Transpose").value, param(hat, "Transpose").value) == (5, -4)
    comp.write(rack, PATH, "pitch", 40)                             # past Drum Synth's 24
    assert (param(kick, "Transpose").value, param(hat, "Transpose").value) == (24, 24)
    comp.write(rack, PATH, "pitch", 3)
    assert (param(kick, "Transpose").value, param(hat, "Transpose").value) == (3, -6)


def test_the_sequencers_octave_rides_a_drum_synth_kit(comp):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    assert comp.set_sequencer_shift(rack, PATH, 12) is True
    assert (param(kick, "Transpose").value, param(hat, "Transpose").value) == (15, 6)
    assert comp.set_sequencer_shift(rack, PATH, 0) is True
    assert (param(kick, "Transpose").value, param(hat, "Transpose").value) == (3, -6)
    assert comp.read(rack, PATH, "pitch") == 3


# --- one pad's sound ------------------------------------------------------------


def test_a_pads_sound_is_its_type_and_model_as_one_number(comp):
    rack = kick_and_hat()
    assert comp.read(rack, PATH, "pad.36.sound") == KICK_90X
    assert comp.read(rack, PATH, "pad.42.sound") == HAT_TR


@pytest.mark.parametrize("sound", range(25))
def test_every_sound_can_be_chosen_and_reads_back(comp, sound):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    ok, stored, detail = comp.write(rack, PATH, "pad.36.sound", sound)
    assert (ok, stored, detail) == (True, sound, "")
    assert comp.read(rack, PATH, "pad.36.sound") == sound
    t, m = SOUNDS[sound]
    assert param(kick, "Sound Type").value == t
    assert param(kick, SOUND_TYPES[t][1]).value == m
    # Nothing else moves: not the pad's other parameters, not another pad.
    touched = {p.name for p in kick.parameters if p.writes}
    assert touched <= {"Sound Type", SOUND_TYPES[t][1]}
    assert all(p.writes == [] for p in hat.parameters)


def test_the_model_is_set_before_the_type_so_no_third_sound_is_heard(comp):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    heard = []
    for name in ("Sound Type", "Perc Model"):
        param(kick, name).add_value_listener(
            lambda: heard.append(sound_index(param(kick, "Sound Type").value, param(
                kick, model_param_name(param(kick, "Sound Type").value)).value))
        )
    comp.write(rack, PATH, "pad.36.sound", BONGO)
    assert heard == [KICK_90X, BONGO]                               # the old one until the new


def test_choosing_the_sound_a_pad_already_plays_writes_nothing(comp):
    rack = kick_and_hat()
    comp.write(rack, PATH, "pad.36.sound", KICK_90X)
    assert all(p.writes == [] for p in synth(rack, 36).parameters)


def test_the_kit_controls_reach_a_pad_whatever_sound_it_plays(comp):
    # The point of the row: the same seven controls on every sound.
    rack = kick_and_hat()
    kick = synth(rack, 36)
    for sound in range(25):
        comp.write(rack, PATH, "pad.36.sound", sound)
        for fn in KIT_FUNCTIONS:
            target = 5 if fn == "pitch" else 0.4
            comp.write(rack, PATH, "pad.36." + fn, target)
            (name,) = FUNCTIONS[fn].bindings["DrumSynth"]
            p = param(kick, name)
            got = p.value if fn == "pitch" else (p.value - p.min) / (p.max - p.min)
            assert got == pytest.approx(target), (sound_name(sound), fn)


def test_the_sound_has_no_kit_value(comp):
    rack = kick_and_hat()
    assert comp.read(rack, PATH, "sound") is None
    ok, stored, detail = comp.write(rack, PATH, "sound", 1)
    assert (ok, stored) == (False, None) and "per pad" in detail
    assert all(p.writes == [] for p in synth(rack, 36).parameters)


def test_a_sound_chosen_in_live_is_followed(comp, emits):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    for row in ("pad.36.sound", "pad.42.sound"):
        comp.subscribe(rack, PATH, row)
    emits.clear()
    hand_edit(param(kick, "Sound Type"), 3)                         # HiHat, in Live's device view
    assert rows(emits) == {"vm.pad.36.sound": HAT_TR}
    emits.clear()
    hand_edit(param(kick, "HiHat Model"), 1)
    assert rows(emits) == {"vm.pad.36.sound": HAT_DIGI}
    emits.clear()
    hand_edit(param(hat, "HiHat TR Attack"), 0.9)                   # a model's own knob is nobody's row
    assert emits == []


def test_a_type_a_later_live_adds_reads_as_no_sound(comp):
    rack = kick_and_hat()
    param(synth(rack, 36), "Sound Type")._value = 9
    assert comp.read(rack, PATH, "pad.36.sound") is None
    comp.write(rack, PATH, "pad.36.sound", KICK_90X)                # and a choice still takes
    assert comp.read(rack, PATH, "pad.36.sound") == KICK_90X


def test_our_own_choice_is_echoed_once_by_the_channel_not_pushed_half_way(comp, emits):
    rack = kick_and_hat()
    comp.subscribe(rack, PATH, "pad.36.sound")
    emits.clear()
    comp.write(rack, PATH, "pad.36.sound", BONGO)
    assert rows(emits) == {}


def test_releasing_the_rack_takes_its_listeners_with_it(comp):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    comp.subscribe(rack, PATH, "pad.36.sound")
    assert param(kick, "Sound Type").listeners and param(kick, "FX Model").listeners
    comp.disconnect()
    assert not param(kick, "Sound Type").listeners and not param(kick, "FX Model").listeners


def test_a_kit_of_samplers_has_no_sound_row(comp):
    rack = make_rack([pad(36, drumcell())])
    assert comp.read(rack, PATH, "pad.36.sound") is None


def test_the_property_channel_synthesises_the_pad_rows():
    for fn in ("sound", "tune", "color"):
        spec = spec_for("DrumGroupDevice", "vm.pad.36." + fn)
        assert spec is not None and spec.computed == PROVIDER_NAME and spec.writable is True, fn
