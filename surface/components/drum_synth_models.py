"""Drum Synth's sounds, by parameter name (ADR-574, ADR-575).

A ``DrumSynth`` lists the same 57 parameters whatever it is playing
(measured on Live 12's `80s Drum Synth Kit`, 2026-12-19; the dump is
``docs/reference/instruments/dumps/Drum_Synth.json``): ``Sound Type``
picks one of nine types, and each type has its own ``… Model`` chooser.
A type and its model together are one **sound**, and there are 25.

A pad's ``sound`` row is that pair as one number: its place in
:data:`SOUNDS`, the types in Live's order and each type's models in
theirs. The interface holds the same list to name them
(``drumVirtualMacros/drumSynthModels.ts``). Each model also owns knobs of
its own (``Kick 90x Attack``); those differ from sound to sound and are
left to Live (ADR-575).

No Live imports; ``tests/test_drum_vm_drum_synth.py`` checks every name
against the dump.
"""

from __future__ import annotations

from typing import Dict, Optional, Tuple

DRUM_SYNTH_CLASS_NAME = "DrumSynth"

#: The parameter that picks the sound type, 0..8.
SOUND_TYPE_PARAM = "Sound Type"

#: One sound type: its label, the parameter that picks its model, its models.
SoundType = Tuple[str, str, Tuple[str, ...]]

SOUND_TYPES: Tuple[SoundType, ...] = (
    ("Kick", "Kick Model", ("Kick 80x", "Kick 90x", "Kick 78")),
    ("Snare", "Snare Model", ("Snare TR", "Snare Modal", "Snare Acoustic")),
    ("Rim Shot", "Rim Model", ("Rim TR", "Zapp")),
    ("HiHat", "HiHat Model", ("HiHat TR", "HiHat Digi", "Spark")),
    ("Clap", "Clap Model", ("Clap TR", "Marbles", "Guiro")),
    ("Tom", "Tom Model", ("Tom 80x", "Tom 90x")),
    ("Percussion", "Perc Model", ("Simple Drum", "Bongo", "Timpani")),
    ("Cymbal", "Cymbal Model", ("Cymbal TR", "Cymbal RH")),
    ("FX", "FX Model", ("Cow TR", "FM", "Metallic", "Liquid")),
)

#: Every sound as ``(type index, model index)``; a ``sound`` row's value is
#: a place in this list.
SOUNDS: Tuple[Tuple[int, int], ...] = tuple(
    (t, m) for t, (_label, _chooser, models) in enumerate(SOUND_TYPES) for m in range(len(models))
)

SOUND_MAX = len(SOUNDS) - 1

#: ``Transpose``'s travel either way, in semitones.
PITCH_RANGE = 24

#: The models pitched by ``Tune`` (a percentage); the rest are pitched by
#: ``Transpose`` (semitones). Live and Push show one or the other, never
#: both: read off Push's own Drum Synth bank in Live 13.0b32, 2026-12-19.
TUNE_MODELS = frozenset((
    "Snare TR", "Snare Acoustic", "Rim TR", "Zapp", "HiHat TR", "HiHat Digi", "Spark",
    "Clap TR", "Cymbal TR", "Cymbal RH", "Cow TR",
))

#: The same, as places in :data:`SOUNDS`.
TUNE_SOUNDS = frozenset(i for i, (t, m) in enumerate(SOUNDS) if SOUND_TYPES[t][2][m] in TUNE_MODELS)

_SOUND_INDEX: Dict[Tuple[int, int], int] = {pair: i for i, pair in enumerate(SOUNDS)}


def sound_index(sound_type, model) -> Optional[int]:
    """The sound a type and a model make, or ``None`` for a pair the list
    does not hold (a later Live's addition) or a value that is no number."""
    try:
        return _SOUND_INDEX.get((int(round(float(sound_type))), int(round(float(model)))))
    except (TypeError, ValueError, OverflowError):
        return None


def model_param_name(sound_type) -> Optional[str]:
    """The parameter that picks the model of ``sound_type`` (0..8)."""
    try:
        i = int(round(float(sound_type)))
    except (TypeError, ValueError, OverflowError):
        return None
    return SOUND_TYPES[i][1] if 0 <= i < len(SOUND_TYPES) else None
