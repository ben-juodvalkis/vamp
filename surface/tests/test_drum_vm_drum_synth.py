"""Drum Synth pads in the Drum Rack's virtual macros (ADR-574, ADR-575).

The fake Drum Synth is built from the dump of the running Live's own
(``docs/reference/instruments/dumps/Drum_Synth.json``, the rig's `80s Drum
Synth Kit`, 2026-12-19), so every name and range here is Live's.
"""

from __future__ import annotations

import json

import pytest

from components.drum_synth_models import (
    SOUND_CONTROLS,
    SOUND_MAX,
    SOUND_TYPE_PARAM,
    SOUND_TYPES,
    SOUNDS,
    TUNE_MODELS,
    TUNE_SOUNDS,
    VOICE_FUNCTIONS,
    VOICE_MODE_MAX,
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

#: The kit controls: what every Drum Synth has, whatever it plays.
KIT_FUNCTIONS = ("pitch", "decay", "gain", "color", "volMod", "timbreMod")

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
    """Pad 36 a Kick 90x (the dump as it is: +3 st), pad 42 a HiHat TR with
    its Tune at -50 % (-12 of the slider's 24) over a leftover Transpose, as
    Ableton's own kits keep one."""
    return make_rack([
        pad(36, drumsynth()),
        pad(42, drumsynth({"Sound Type": 3, "HiHat Model": 0, "HiHat TR Attack": 0.3,
                           "HiHat TR Noise": 0.7, "HiHat TR Type": 1, "Transpose": -6.0, "Tune": 0.25,
                           "Decay": 0.5, "Color": 0.75})),
    ])


def pitches(device):
    """``(Transpose, Tune)``, the two parameters behind one pad's pitch."""
    return param(device, "Transpose").value, param(device, "Tune").value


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
    for fn in KIT_FUNCTIONS[1:]:
        (name,) = FUNCTIONS[fn].bindings["DrumSynth"]
        assert not params[name]["is_quantized"], fn
    # Pitch is two of them, one or the other by sound.
    assert (params["Transpose"]["min"], params["Transpose"]["max"]) == (-24, 24)
    assert (params["Tune"]["min"], params["Tune"]["max"]) == (0, 1)


def test_eleven_sounds_are_pitched_by_tune_and_the_rest_by_transpose():
    assert TUNE_MODELS <= {m for _t, _c, models in SOUND_TYPES for m in models}
    assert {sound_name(i) for i in TUNE_SOUNDS} == TUNE_MODELS and len(TUNE_SOUNDS) == 11
    # Types are not enough to tell: a snare and a clap come both ways.
    assert HAT_TR in TUNE_SOUNDS and KICK_90X not in TUNE_SOUNDS
    assert {"Snare TR", "Clap TR"} <= TUNE_MODELS and not {"Snare Modal", "Guiro"} & TUNE_MODELS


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
    apart = param(hat, "Color").value - param(kick, "Color").value
    assert apart > 0.1
    assert comp.read(rack, PATH, "color") == pytest.approx(param(kick, "Color").value)      # the first pad's
    comp.write(rack, PATH, "color", 0.6)
    assert param(kick, "Color").value == pytest.approx(0.6)
    assert param(hat, "Color").value == pytest.approx(0.6 + apart)
    comp.write(rack, PATH, "volMod", 0.25)
    assert param(kick, "Vol Mod Amt").value == pytest.approx(0.25)
    comp.write(rack, PATH, "timbreMod", 0.5)
    assert param(kick, "Timbre Mod Amt").value == pytest.approx(0.5)


def test_pitch_moves_the_parameter_each_pads_sound_uses(comp):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    assert comp.read(rack, PATH, "pitch") == 3
    assert comp.read(rack, PATH, "pad.36.pitch") == 3
    assert comp.read(rack, PATH, "pad.42.pitch") == -12             # its Tune, not the leftover -6
    comp.write(rack, PATH, "pitch", 5)                              # the kit keeps its tuning
    assert param(kick, "Transpose").value == 5
    assert param(hat, "Tune").value == pytest.approx(14 / 48)       # -10
    comp.write(rack, PATH, "pitch", 40)                             # past Drum Synth's 24
    assert (param(kick, "Transpose").value, param(hat, "Tune").value) == (24, 1.0)
    comp.write(rack, PATH, "pitch", 3)
    assert (param(kick, "Transpose").value, param(hat, "Tune").value) == (3, 0.25)


def place(name):
    return next(i for i in range(len(SOUNDS)) if sound_name(i) == name)


def tuned(name, tune):
    sound_type, model = SOUNDS[place(name)]
    return drumsynth({"Sound Type": sound_type, SOUND_TYPES[sound_type][1]: model, "Tune": tune})


def tuned_kit():
    """Four Tunes read off Ableton's 80s Drum Synth Kit, beside the kick at
    +3: a rim at the very top, a clap at 8.27 of the slider's 24, a cowbell at
    -5.15 and a hat at -7.2."""
    return make_rack([
        pad(36, drumsynth()),
        pad(37, tuned("Rim TR", 1.0)),
        pad(39, tuned("Clap TR", 0.6722)),
        pad(50, tuned("Cow TR", 0.3927)),
        pad(51, tuned("HiHat TR", 0.35)),
    ])


def tunes(rack):
    return [param(synth(rack, n), "Tune").value for n in (37, 39, 50, 51)]


def test_a_kit_move_and_back_leaves_every_tune_where_it_was(comp):
    rack = tuned_kit()
    was = tunes(rack)
    assert [comp.read(rack, PATH, "pad.%d.pitch" % n) for n in (37, 39, 50, 51)] == [24, 8, -5, -7]
    for value in (-1, 2, 3):
        comp.write(rack, PATH, "pitch", value)
        assert tunes(rack) == pytest.approx([t + (value - 3) / 48 for t in was])
        assert comp.read(rack, PATH, "pad.39.pitch") == 8 + value - 3
    comp.set_sequencer_shift(rack, PATH, 12)
    comp.set_sequencer_shift(rack, PATH, 0)
    assert tunes(rack) == pytest.approx(was)


def test_a_tune_pushed_past_the_end_comes_back_to_its_own_place(comp):
    rack = tuned_kit()
    was = tunes(rack)
    for value in (24, -24, 3):
        comp.write(rack, PATH, "pitch", value)
        assert all(0 <= t <= 1 for t in tunes(rack))
    assert tunes(rack) == pytest.approx(was)


def test_a_tune_turned_in_live_is_the_pads_new_place(comp):
    rack = tuned_kit()
    comp.write(rack, PATH, "pitch", 5)
    clap = param(synth(rack, 39), "Tune")
    hand_edit(clap, 0.5044)                                         # +0.21
    assert comp.read(rack, PATH, "pad.39.pitch") == 0
    comp.write(rack, PATH, "pitch", 7)
    assert clap.value == pytest.approx(0.5044 + 2 / 48)
    hand_edit(clap, 1.0)                                            # to the end, by hand
    comp.write(rack, PATH, "pitch", 6)
    assert clap.value == pytest.approx(47 / 48)


def test_a_pad_stepped_round_the_sounds_keeps_its_fine_tuning(comp):
    rack = tuned_kit()
    clap = synth(rack, 39)
    for sound in [*range(place("Clap TR") + 1, 25), *range(place("Clap TR") + 1)]:
        comp.write(rack, PATH, "pad.39.sound", sound)
        assert comp.read(rack, PATH, "pad.39.pitch") == 8, sound_name(sound)
    assert param(clap, "Tune").value == pytest.approx(0.6722)
    # A kick has none to hand on, whatever was left under it.
    kick = synth(rack, 36)
    param(kick, "Tune").value = 0.6722
    comp.write(rack, PATH, "pad.36.sound", HAT_TR)
    assert param(kick, "Tune").value == pytest.approx(27 / 48)


def test_one_pads_pitch_leaves_the_other_pads_alone(comp):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    comp.write(rack, PATH, "pad.42.pitch", 0)
    assert param(hat, "Tune").value == pytest.approx(0.5)
    assert all(p.writes == [] for p in kick.parameters)


def test_the_sequencers_octave_rides_a_drum_synth_kit(comp):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    assert comp.set_sequencer_shift(rack, PATH, 12) is True
    assert (param(kick, "Transpose").value, param(hat, "Tune").value) == (15, 0.5)
    assert comp.set_sequencer_shift(rack, PATH, 0) is True
    assert (param(kick, "Transpose").value, param(hat, "Tune").value) == (3, 0.25)
    assert comp.read(rack, PATH, "pitch") == 3


def test_a_sound_changed_under_a_held_octave_is_not_left_up_there(comp):
    # Kick (Transpose) -> hat (Tune) while the step is held, then back.
    rack = kick_and_hat()
    kick = synth(rack, 36)
    comp.set_sequencer_shift(rack, PATH, 12)
    comp.write(rack, PATH, "pad.36.sound", HAT_TR)
    assert comp.read(rack, PATH, "pad.36.pitch") == 3
    comp.set_sequencer_shift(rack, PATH, 0)
    assert pitches(kick) == (3, pytest.approx(27 / 48))
    hand_edit(param(kick, "Sound Type"), 0)                         # back to a kick, in Live
    assert comp.read(rack, PATH, "pad.36.pitch") == 3


def test_a_parameter_out_of_use_and_held_by_a_macro_does_not_cost_the_pad_its_pitch(comp):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    param(kick, "Tune").is_enabled = False
    comp.write(rack, PATH, "pad.36.pitch", 7)
    assert pitches(kick) == (7, 0.5)
    ok, _stored, _detail = comp.write(rack, PATH, "pad.36.sound", HAT_TR)
    assert ok and comp.read(rack, PATH, "pad.36.sound") == HAT_TR
    assert param(kick, "Tune").writes == []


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
    # The kick's +3 st goes with it onto a sound pitched by Tune.
    touched = {p.name for p in kick.parameters if p.writes}
    carried = {"Tune"} if sound in TUNE_SOUNDS else set()
    assert carried <= touched <= {"Sound Type", SOUND_TYPES[t][1]} | carried
    assert comp.read(rack, PATH, "pad.36.pitch") == 3
    assert all(p.writes == [] for p in hat.parameters)


def test_a_pad_stepped_through_every_sound_keeps_its_pitch(comp):
    rack = kick_and_hat()
    hat = synth(rack, 42)
    for sound in [*range(HAT_TR, 25), *range(HAT_TR + 1)]:
        comp.write(rack, PATH, "pad.42.sound", sound)
        assert comp.read(rack, PATH, "pad.42.pitch") == -12, sound_name(sound)
    assert param(hat, "Tune").value == 0.25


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
    # The point of the row: the same controls on every sound.
    rack = kick_and_hat()
    kick = synth(rack, 36)
    for sound in range(25):
        comp.write(rack, PATH, "pad.36.sound", sound)
        for fn in KIT_FUNCTIONS:
            target = 5 if fn == "pitch" else 0.4
            comp.write(rack, PATH, "pad.36." + fn, target)
            if fn == "pitch":
                assert pitches(kick) == (5, pytest.approx(29 / 48)), sound_name(sound)
                continue
            (name,) = FUNCTIONS[fn].bindings["DrumSynth"]
            p = param(kick, name)
            assert (p.value - p.min) / (p.max - p.min) == pytest.approx(target), (sound_name(sound), fn)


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
    hand_edit(param(hat, "HiHat TR Attack"), 0.9)                   # nobody opened its own knobs' rows
    assert emits == []


def test_a_sound_chosen_in_live_re_emits_the_pads_pitch(comp, emits):
    # It may be pitched by the other parameter, and hold another pitch.
    rack = kick_and_hat()
    comp.subscribe(rack, PATH, "pad.36.pitch")
    emits.clear()
    hand_edit(param(synth(rack, 36), "Sound Type"), 3)
    assert rows(emits) == {"vm.pad.36.pitch": 0}                    # its Tune, untouched so far


def test_a_type_a_later_live_adds_reads_as_no_sound(comp):
    rack = kick_and_hat()
    param(synth(rack, 36), "Sound Type")._value = 9
    assert comp.read(rack, PATH, "pad.36.sound") is None
    assert comp.read(rack, PATH, "pad.36.pitch") == 3               # its Transpose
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


# --- what one sound has to itself ------------------------------------------------


def voice(comp, rack, note):
    return [comp.read(rack, PATH, "pad.%d.%s" % (note, fn)) for fn in VOICE_FUNCTIONS]


def test_every_parameter_live_lists_is_shared_or_one_sounds_own():
    params = dump_params()
    assert list(SOUND_CONTROLS) == [sound_name(i) for i in range(25)]
    own = [n for knobs, switch in SOUND_CONTROLS.values() for n in (*knobs, *([switch] if switch else []))]
    assert len(own) == len(set(own)) == 37
    for knobs, switch in SOUND_CONTROLS.values():
        assert len(knobs) <= 3
        assert all((params[k]["min"], params[k]["max"], params[k]["is_quantized"]) == (0, 1, False) for k in knobs)
        assert switch is None or params[switch]["is_quantized"]
    assert max(params[s]["max"] for _k, s in SOUND_CONTROLS.values() if s) == VOICE_MODE_MAX
    # No knob of a model's is left out.
    shared = {"Device On", "Sound Type", "Transpose", "Tune", "Decay", "Color", "Volume", "Vol Mod Amt", "Timbre Mod Amt"}
    rest = set(params) - shared - set(own) - {c for _l, c, _m in SOUND_TYPES}
    assert not {n for n in rest if any(n.startswith(m) for m in SOUND_CONTROLS)}, rest


def test_a_pads_own_knobs_are_its_sounds(comp):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    assert voice(comp, rack, 36) == [
        pytest.approx(param(kick, "Kick 90x Attack").value), pytest.approx(param(kick, "Kick 90x Bend").value), None, None,
    ]
    assert voice(comp, rack, 42) == [pytest.approx(0.3), pytest.approx(0.7), None, 1]


@pytest.mark.parametrize("sound", range(25))
def test_every_sounds_own_controls_move_its_parameters_alone(comp, sound):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    comp.write(rack, PATH, "pad.36.sound", sound)
    for p in kick.parameters:
        p.writes.clear()
    knobs, switch = SOUND_CONTROLS[sound_name(sound)]
    for i, fn in enumerate(VOICE_FUNCTIONS[:3]):
        comp.write(rack, PATH, "pad.36." + fn, 0.35)
        if i < len(knobs):
            assert param(kick, knobs[i]).value == pytest.approx(0.35)
            assert comp.read(rack, PATH, "pad.36." + fn) == pytest.approx(0.35)
        else:
            assert comp.read(rack, PATH, "pad.36." + fn) is None
    comp.write(rack, PATH, "pad.36.voiceMode", 2)                   # past a two-way switch
    if switch:
        assert param(kick, switch).value == param(kick, switch).max == comp.read(rack, PATH, "pad.36.voiceMode")
    else:
        assert comp.read(rack, PATH, "pad.36.voiceMode") is None
    assert {p.name for p in kick.parameters if p.writes} == {*knobs, *([switch] if switch else [])}
    assert all(p.writes == [] for p in synth(rack, 42).parameters)


def test_a_sounds_own_controls_have_no_kit_value(comp):
    rack = kick_and_hat()
    f = json.loads(comp.read(rack, PATH, MEMBERS_KEY))["functions"]
    for fn in VOICE_FUNCTIONS:
        assert comp.read(rack, PATH, fn) is None and fn not in f
        ok, _stored, detail = comp.write(rack, PATH, fn, 1)
        assert not ok and "per pad" in detail


def test_a_new_sound_re_emits_the_pads_own_controls(comp, emits):
    # Chosen here, or in Live: they are other parameters now.
    rack = kick_and_hat()
    kick = synth(rack, 36)
    for fn in VOICE_FUNCTIONS:
        comp.subscribe(rack, PATH, "pad.36." + fn)
    emits.clear()
    comp.write(rack, PATH, "pad.36.sound", HAT_TR)
    here = rows(emits)
    assert here == {
        "vm.pad.36.voice1": pytest.approx(param(kick, "HiHat TR Attack").value),
        "vm.pad.36.voice2": pytest.approx(param(kick, "HiHat TR Noise").value),
        "vm.pad.36.voice3": None,
        "vm.pad.36.voiceMode": param(kick, "HiHat TR Type").value,
    }
    emits.clear()
    hand_edit(param(kick, "Sound Type"), 0)
    assert rows(emits)["vm.pad.36.voice1"] == pytest.approx(param(kick, "Kick 90x Attack").value)
    assert rows(emits)["vm.pad.36.voiceMode"] is None


def test_a_sounds_own_knob_turned_in_live_is_followed(comp, emits):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    for fn in VOICE_FUNCTIONS:
        comp.subscribe(rack, PATH, "pad.36." + fn)
    emits.clear()
    hand_edit(param(kick, "Kick 90x Bend"), 0.9)
    assert rows(emits) == {"vm.pad.36.voice2": pytest.approx(0.9)}
    # The watch moves with the sound, whoever changed it.
    for change in (lambda: comp.write(rack, PATH, "pad.36.sound", HAT_TR), lambda: hand_edit(param(kick, "Sound Type"), 3)):
        change()
        assert not param(kick, "Kick 90x Bend").listeners
        emits.clear()
        hand_edit(param(kick, "HiHat TR Type"), 1)
        assert rows(emits) == {"vm.pad.36.voiceMode": 1}
        hand_edit(param(kick, "HiHat TR Type"), 0)
        hand_edit(param(kick, "Sound Type"), 0)
    comp.disconnect()
    assert not any(p.listeners for p in kick.parameters)


def test_our_own_write_of_a_sounds_own_knob_is_not_pushed_back(comp, emits):
    rack = kick_and_hat()
    comp.subscribe(rack, PATH, "pad.36.voice1")
    emits.clear()
    comp.write(rack, PATH, "pad.36.voice1", 0.6)
    assert rows(emits) == {}


def test_a_kit_of_samplers_has_no_sound_row(comp):
    rack = make_rack([pad(36, drumcell())])
    for fn in ("sound", *VOICE_FUNCTIONS):
        assert comp.read(rack, PATH, "pad.36." + fn) is None


def test_the_property_channel_synthesises_the_pad_rows():
    for fn in ("sound", "color", *VOICE_FUNCTIONS):
        spec = spec_for("DrumGroupDevice", "vm.pad.36." + fn)
        assert spec is not None and spec.computed == PROVIDER_NAME and spec.writable is True, fn
