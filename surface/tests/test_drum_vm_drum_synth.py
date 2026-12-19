"""Drum Synth pads in the Drum Rack's virtual macros (ADR-574).

The fake Drum Synth is built from the dump of the running Live's own
(``docs/reference/instruments/dumps/Drum_Synth.json``, the rig's `80s Drum
Synth Kit`, 2026-12-19), so every name and range here is Live's.
"""

from __future__ import annotations

import json

import pytest

from components.drum_synth_models import (
    SOUND_TYPE_PARAM,
    SOUND_TYPES,
    VOICE_KNOBS,
    model_for,
    model_param_name,
)
from components.DrumVirtualMacroComponent import (
    FUNCTIONS,
    MEMBERS_KEY,
    PROVIDER_NAME,
    RESEED_DELAY_MS,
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

#: What every Drum Synth shares, whatever it plays.
SHARED = {"Transpose", "Tune", "Decay", "Color", "Volume", "Vol Mod Amt", "Timbre Mod Amt"}
SHARED_SWITCHES = {"Device On", SOUND_TYPE_PARAM, "Vol Mod Src", "Timbre Mod Src"}


@pytest.fixture
def emits():
    return []


@pytest.fixture
def comp(emits):
    return DrumVirtualMacroComponent(emit=lambda a, args: emits.append((a, args)))


def dump_params():
    return {p["name"]: p for p in json.loads(DRUM_SYNTH_DUMP.read_text())["parameters"]}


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


# --- the table is Live's ------------------------------------------------------


def test_the_sound_types_and_models_are_the_ones_live_lists():
    params = dump_params()
    assert [t[0] for t in SOUND_TYPES] == labels(params[SOUND_TYPE_PARAM])
    for label, chooser, models in SOUND_TYPES:
        assert params[chooser]["is_quantized"], chooser
        assert [m[0] for m in models] == labels(params[chooser]), label
        assert params[chooser]["max"] == len(models) - 1


def test_every_model_knob_and_switch_is_a_parameter_live_lists():
    params = dump_params()
    for _label, _chooser, models in SOUND_TYPES:
        for name, knobs, switch in models:
            assert len(knobs) <= VOICE_KNOBS, name
            for knob in knobs:
                p = params[knob]
                assert not p["is_quantized"] and (p["min"], p["max"]) == (0, 1), knob
            if switch is not None:
                assert params[switch]["is_quantized"], switch


def test_no_parameter_of_the_device_is_left_without_an_owner():
    # Every parameter is either shared by all models or one model's own:
    # a knob the table forgot would be a control the view can never show.
    params = dump_params()
    owned_knobs = [k for _l, _c, models in SOUND_TYPES for _n, knobs, _s in models for k in knobs]
    owned_switches = [s for _l, _c, models in SOUND_TYPES for _n, _k, s in models if s]
    choosers = [c for _l, c, _m in SOUND_TYPES]
    assert len(set(owned_knobs)) == len(owned_knobs)
    continuous = {n for n, p in params.items() if not p["is_quantized"]}
    quantized = {n for n, p in params.items() if p["is_quantized"]}
    assert continuous == SHARED | set(owned_knobs)
    assert quantized == SHARED_SWITCHES | set(choosers) | set(owned_switches)


def test_the_kit_wide_bindings_name_parameters_live_lists():
    params = dump_params()
    for fn in ("pitch", "decay", "gain", "tune", "color", "volMod", "timbreMod"):
        (name,) = FUNCTIONS[fn].bindings["DrumSynth"]
        assert name in SHARED and name in params, fn
    assert (params["Transpose"]["min"], params["Transpose"]["max"]) == (-24, 24)


def test_model_lookup_is_total():
    assert model_param_name(0) == "Kick Model" and model_param_name(8) == "FX Model"
    assert model_for(0, 1) == ("Kick 90x", ("Kick 90x Attack", "Kick 90x Bend"), None)
    assert model_for(3, 0)[2] == "HiHat TR Type"
    assert model_for(6, 2)[1] == ("Timpani Attack", "Timpani Bend", "Timpani Time")
    # A type or model a later Live adds, or a value that is not a number.
    for bad in (9, -1, None, "x"):
        assert model_param_name(bad) is None
        assert model_for(bad, 0) is None
    assert model_for(0, 3) is None and model_for(0, None) is None


# --- the kit-wide controls ----------------------------------------------------


def test_a_drum_synth_kit_binds_the_kit_controls(comp):
    rack = kick_and_hat()
    census = json.loads(comp.read(rack, PATH, MEMBERS_KEY))
    assert census["padClasses"] == {"DrumSynth": 2}
    f = census["functions"]
    for fn in ("pitch", "decay", "gain", "tune", "color", "volMod", "timbreMod"):
        assert f[fn] == {"members": 2, "held": 0}, fn
    # Nothing of a sampler's, and no filter: a Drum Synth has none.
    for fn in ("fx1", "attack", "start", "filterFreq", "filterRes"):
        assert f[fn] == {"members": 0, "held": 0}, fn
    # One pad's sound has no kit control, so the census does not count it.
    for fn in ("synthType", "synthModel", "voice1", "voice2", "voice3", "voiceMode"):
        assert fn not in f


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


def test_pad_rows_read_the_pads_type_model_and_that_models_knobs(comp):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    assert comp.read(rack, PATH, "pad.36.synthType") == 0           # Kick
    assert comp.read(rack, PATH, "pad.36.synthModel") == 1          # Kick 90x
    assert comp.read(rack, PATH, "pad.36.voice1") == pytest.approx(param(kick, "Kick 90x Attack").value)
    assert comp.read(rack, PATH, "pad.36.voice2") == pytest.approx(param(kick, "Kick 90x Bend").value)
    assert comp.read(rack, PATH, "pad.36.voice3") is None           # a Kick 90x has two
    assert comp.read(rack, PATH, "pad.36.voiceMode") is None        # and no switch
    assert comp.read(rack, PATH, "pad.42.synthType") == 3           # HiHat
    assert comp.read(rack, PATH, "pad.42.synthModel") == 0          # HiHat TR
    assert comp.read(rack, PATH, "pad.42.voice1") == pytest.approx(0.3)
    assert comp.read(rack, PATH, "pad.42.voice2") == pytest.approx(0.7)
    assert comp.read(rack, PATH, "pad.42.voiceMode") == 1           # Type II


def test_a_pad_knob_moves_that_pad_alone(comp):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    ok, stored, detail = comp.write(rack, PATH, "pad.36.voice1", 0.4)
    assert (ok, stored, detail) == (True, pytest.approx(0.4), "")
    assert param(kick, "Kick 90x Attack").value == pytest.approx(0.4)
    assert param(hat, "Kick 90x Attack").writes == []               # the hat's unused copy
    assert param(hat, "HiHat TR Attack").writes == []
    comp.write(rack, PATH, "pad.42.voiceMode", 0)
    assert param(hat, "HiHat TR Type").value == 0
    # A row the model does not have is dropped.
    comp.write(rack, PATH, "pad.36.voice3", 0.9)
    assert all(p.writes == [] for p in kick.parameters if p.name.startswith("Timpani"))
    # Absolute, with no kit value behind it: no deviation is kept for one.
    assert not any(fn.startswith("voice") for fn in comp.debug_state(PATH)["deviations"])


def test_the_pad_only_rows_have_no_kit_value(comp):
    rack = kick_and_hat()
    for fn in ("synthType", "synthModel", "voice1", "voiceMode"):
        assert comp.read(rack, PATH, fn) is None
        ok, stored, detail = comp.write(rack, PATH, fn, 1)
        assert (ok, stored) == (False, None) and "per pad" in detail, fn
    assert all(p.writes == [] for p in synth(rack, 36).parameters)


def test_choosing_a_model_puts_its_knobs_behind_the_pads_rows(comp, emits):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    for row in ("pad.36.synthModel", "pad.36.voice1", "pad.36.voice2", "pad.42.voice1"):
        comp.subscribe(rack, PATH, row)
    emits.clear()
    ok, stored, _ = comp.write(rack, PATH, "pad.36.synthModel", 2)  # Kick 78
    assert (ok, stored) == (True, 2)
    assert param(kick, "Kick Model").value == 2
    # The pad's rows are the Kick 78's now, pushed without being asked.
    got = rows(emits)
    assert got["vm.pad.36.synthModel"] == 2
    assert got["vm.pad.36.voice1"] == pytest.approx(param(kick, "Kick 78 Click").value)
    assert got["vm.pad.36.voice2"] == pytest.approx(param(kick, "Kick 78 Bend").value)
    comp.write(rack, PATH, "pad.36.voice1", 0.8)
    assert param(kick, "Kick 78 Click").value == pytest.approx(0.8)
    assert param(kick, "Kick 90x Attack").writes == []


def test_choosing_a_type_changes_the_model_chooser_and_the_knobs(comp, emits):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    for row in ("pad.36.synthType", "pad.36.synthModel", "pad.36.voice1", "pad.36.voice3"):
        comp.subscribe(rack, PATH, row)
    param(kick, "Perc Model")._value = 2                            # its Percussion is a Timpani
    emits.clear()
    comp.write(rack, PATH, "pad.36.synthType", 6)                   # Percussion
    assert param(kick, "Sound Type").value == 6
    got = rows(emits)
    assert got["vm.pad.36.synthType"] == 6
    assert got["vm.pad.36.synthModel"] == 2
    assert got["vm.pad.36.voice3"] == pytest.approx(param(kick, "Timpani Time").value)
    # The model chooser is the new type's.
    comp.write(rack, PATH, "pad.36.synthModel", 1)                  # Bongo
    assert param(kick, "Perc Model").value == 1 and param(kick, "Kick Model").writes == []
    assert comp.read(rack, PATH, "pad.36.voice1") == pytest.approx(param(kick, "Bongo Drive").value)
    assert comp.read(rack, PATH, "pad.36.voice3") is None


def test_a_type_change_waits_for_the_deferred_re_read_in_live(emits):
    # In Live the re-read is scheduled, never run inside the write.
    scheduled = []
    comp = DrumVirtualMacroComponent(
        emit=lambda a, args: emits.append((a, args)),
        schedule_delayed=lambda ms, fn: scheduled.append((ms, fn)),
    )
    rack = kick_and_hat()
    comp.subscribe(rack, PATH, "pad.36.voice1")
    emits.clear()
    comp.write(rack, PATH, "pad.36.synthModel", 0)                  # Kick 80x
    delays = [ms for ms, _ in scheduled]
    assert delays.count(RESEED_DELAY_MS) == 1                       # once, not once per listener
    assert rows(emits) == {}
    next(fn for ms, fn in scheduled if ms == RESEED_DELAY_MS)()
    assert rows(emits)["vm.pad.36.voice1"] == pytest.approx(param(synth(rack, 36), "Kick 80x Click").value)


def test_a_type_chosen_in_live_is_followed(comp, emits):
    rack = kick_and_hat()
    kick = synth(rack, 36)
    for row in ("pad.36.synthType", "pad.36.voice1", "pad.36.voiceMode"):
        comp.subscribe(rack, PATH, row)
    emits.clear()
    hand_edit(param(kick, "Sound Type"), 3)                         # HiHat, in Live's device view
    got = rows(emits)
    assert got["vm.pad.36.synthType"] == 3
    assert got["vm.pad.36.voice1"] == pytest.approx(param(kick, "HiHat TR Attack").value)
    assert got["vm.pad.36.voiceMode"] == 0
    emits.clear()
    hand_edit(param(kick, "HiHat Model"), 1)                        # HiHat Digi
    assert rows(emits)["vm.pad.36.voice1"] == pytest.approx(param(kick, "HiHat Digi Attack").value)


def test_a_model_knob_or_switch_turned_in_live_re_emits_the_pads_row(comp, emits):
    rack = kick_and_hat()
    kick, hat = synth(rack, 36), synth(rack, 42)
    for row in ("pad.36.voice2", "pad.42.voice2", "pad.42.voiceMode"):
        comp.subscribe(rack, PATH, row)
    emits.clear()
    hand_edit(param(kick, "Kick 90x Bend"), 0.66)
    assert rows(emits)["vm.pad.36.voice2"] == pytest.approx(0.66)
    emits.clear()
    hand_edit(param(hat, "HiHat TR Type"), 0)
    assert rows(emits)["vm.pad.42.voiceMode"] == 0
    # Another model's knob on the same device is nobody's row.
    emits.clear()
    hand_edit(param(kick, "Kick 78 Bend"), 0.9)
    assert emits == []


def test_a_kit_of_samplers_has_no_pad_sound_rows(comp):
    rack = make_rack([pad(36, drumcell())])
    for fn in ("synthType", "synthModel", "voice1", "voiceMode"):
        assert comp.read(rack, PATH, "pad.36." + fn) is None


def test_the_property_channel_synthesises_the_pad_rows():
    for fn in ("synthType", "synthModel", "voice1", "voice2", "voice3", "voiceMode", "tune", "color"):
        spec = spec_for("DrumGroupDevice", "vm.pad.36." + fn)
        assert spec is not None and spec.computed == PROVIDER_NAME and spec.writable is True, fn
