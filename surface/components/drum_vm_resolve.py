"""drum_vm_resolve — reading a Drum Rack's pads off the LOM (ADR-428; split
out of ``DrumVirtualMacroComponent`` on 2026-09-10, issue #491 E0).

The guarded reads the resolve walk is built from: a pad's first chain and
its devices, the instrument on it, the chain's colour and volume, a
device's parameters by name, and one :class:`_Member` record per bound
parameter. Every read swallows the LOM's raise family and answers
``None`` / empty, so one torn-down handle cannot abort a kit walk. Pure
functions of the objects handed in — shared by the virtual-macro
component and the pad-chain component (issue #491).

:func:`build_members` is the whole kit walk built from them (moved out of
``DrumVirtualMacroComponent._resolve``, 2026-11-25): every pad once, the
census rows and each pad's member parameters, returned as a
:class:`PadWalk`.
"""

from __future__ import annotations

import logging
import math
from collections import deque
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional, Tuple

from .drum_synth_models import (
    DRUM_SYNTH_CLASS_NAME,
    PITCH_RANGE,
    SOUND_MAX,
    SOUND_TYPE_PARAM,
    SOUND_TYPES,
    SOUNDS,
    TUNE_SOUNDS,
    VOICE_FUNCTIONS,
    VOICE_MODE_MAX,
    VOICE_PARAMS,
    model_param_name,
    sound_index,
)
from .drum_vm_functions import (
    _LOM_ERRORS,
    BOUND_CLASSES,
    CHAIN_VOLUME_NAME,
    DRUM_RACK_CLASS_NAME,
    FAMILY_MACRO_NAMES,
    FUNCTIONS,
    INSTRUMENT_RACK_CLASS_NAME,
    MACRO_FUNCTION_PREFIX,
    MACRO_SLOTS,
    PAD_CHAIN_CLASS_NAME,
    PAD_MUTE_NAME,
    PAD_NAME_MAX,
    RACK_NON_MACRO_PARAMS,
    VirtualMacro,
    is_empty_macro_name,
    is_pitch_macro_name,
    macro_function,
    _float_or_none,
    _is_instrument,
    _safe_class_name,
)
from .drum_vm_state import _Member

logger = logging.getLogger("looping")


def find_track_drum_rack(track, track_path: str) -> Tuple[Optional[object], str]:
    """The Drum Rack a track's instrument contains, and its device path:
    a top-level ``DrumGroupDevice``, or one nested one level down in an
    Instrument Rack's chain (196 library kits ship that way). ``(None,
    "")`` for everything else — melodic instruments, plain Instrument
    Racks, audio tracks.

    The one test for "is this a drum track" wherever pitch has to go
    somewhere (issue #489 addendum, the user's rule): by device class,
    never by macro name. Permute's pitch steps
    (``SequencerComponent._resolve_route``) and the clip view's ±12
    (``TrackTransposeComponent``) both ask it.
    """
    try:
        devices = list(track.devices or ())
    except _LOM_ERRORS:
        return None, ""
    for di, dev in enumerate(devices):
        cls = _safe_class_name(dev)
        if cls == DRUM_RACK_CLASS_NAME:
            return dev, "%s/devices/%d" % (track_path, di)
        if cls != INSTRUMENT_RACK_CLASS_NAME:
            continue
        try:
            chains = list(dev.chains or ())
        except _LOM_ERRORS:
            continue
        for ci, chain in enumerate(chains):
            try:
                inner = list(chain.devices or ())
            except _LOM_ERRORS:
                continue
            for ki, sub in enumerate(inner):
                if _safe_class_name(sub) == DRUM_RACK_CLASS_NAME:
                    return sub, "%s/devices/%d/chains/%d/devices/%d" % (track_path, di, ci, ki)
    return None, ""


def is_pipeline_family(macros: List[object]) -> bool:
    if len(macros) < 3:
        return False
    try:
        return (
            getattr(macros[1], "name", "") == FAMILY_MACRO_NAMES[0]
            and getattr(macros[2], "name", "") == FAMILY_MACRO_NAMES[1]
        )
    except _LOM_ERRORS:
        return False


def pad_devices(pad):
    """The devices on the pad's first chain, or ``None`` for an empty
    pad (no chain)."""
    try:
        chains = list(pad.chains or ())
    except _LOM_ERRORS:
        return None
    if not chains:
        return None
    try:
        return list(chains[0].devices or ())
    except _LOM_ERRORS:
        return None


def pad_chain_volume(pad):
    """The pad's first chain's mixer volume (``Chain Volume``, 0..1,
    0.85 = 0 dB — measured on `Bright Room`), or ``None``. The ``gain``
    member for a nested-rack pad, whose instrument's own Volume sits
    inside the rack where no name lookup reaches it."""
    try:
        chains = list(pad.chains or ())
        if not chains:
            return None
        return chains[0].mixer_device.volume
    except _LOM_ERRORS:
        return None


class PadMuteParam:
    """``DrumPad.mute`` dressed as a two-state ``DeviceParameter`` (0 / 1),
    so the ``chainMute`` function writes, reads and seeds it through the
    same member path as every parameter. It is a property with its own
    listener pair on the LOM, not a parameter."""

    __slots__ = ("pad",)
    min = 0.0
    max = 1.0
    is_quantized = True
    is_enabled = True
    name = "Mute"

    def __init__(self, pad):
        self.pad = pad

    @property
    def value(self):
        return 1 if self.pad.mute else 0

    @value.setter
    def value(self, v):
        self.pad.mute = bool(v)

    def add_value_listener(self, cb):
        self.pad.add_mute_listener(cb)

    def remove_value_listener(self, cb):
        self.pad.remove_mute_listener(cb)


class DrumSynthPitchParam:
    """A Drum Synth's ``Transpose`` and ``Tune`` dressed as one
    ``DeviceParameter`` in semitones (ADR-575). A sound is pitched by one of
    them and ignores the other (``drum_synth_models.TUNE_SOUNDS``); ``Tune``'s
    whole travel stands for ``Transpose``'s −24..24.

    It reads the one the pad's sound uses and writes both, so a sound changed
    in Live finds the pitch where it was left, and no sequencer step stays
    held in the one that went out of use.

    It counts in whole semitones, as every pad's pitch does, and a ``Tune``
    that stands between two keeps its distance (:attr:`_fine`): Ableton's own
    kits tune a clap to 8.27 on this scale, and a move of the kit and back
    must not leave it on 8. ``_ours`` holds the last few places we put
    ``Tune``, each with the semitone it stands for: a read that finds one is
    not a hand edit, even at the end of the travel where the distance does not
    show, and even when Live still answers a write behind."""

    __slots__ = ("sound", "transpose", "tune", "_fine", "_ours")
    #: Two readings of ``Tune`` this close are one (Live keeps it as a float32).
    _SAME = 1e-6
    min = float(-PITCH_RANGE)
    max = float(PITCH_RANGE)
    is_quantized = False
    name = "Pitch"

    def __init__(self, sound: "DrumSynthSoundParam", transpose, tune):
        self.sound = sound
        self.transpose = transpose
        self.tune = tune
        self._fine = 0.0
        self._ours = deque(maxlen=4)

    def _used_by(self, sound):
        return self.tune if sound in TUNE_SOUNDS else self.transpose

    def _write(self, param, semitones) -> None:
        semitones = int(round(float(semitones)))
        if param is self.transpose:
            param.value = float(semitones)
            return
        t = (semitones + self._fine + PITCH_RANGE) / float(2 * PITCH_RANGE)
        value = param.min + max(0.0, min(1.0, t)) * (param.max - param.min)
        param.value = value
        self._ours.append((value, semitones))

    def _read_tune(self):
        """``(semitones, fine)`` as ``Tune`` stands."""
        value = self.tune.value
        for ours, semitones in reversed(self._ours):
            if abs(value - ours) <= self._SAME:
                return semitones, self._fine
        t = (value - self.tune.min) / (self.tune.max - self.tune.min)
        exact = t * 2 * PITCH_RANGE - PITCH_RANGE
        semitones = int(math.floor(exact + 0.5))
        return semitones, exact - semitones

    def _keep_fine(self) -> None:
        """Before a write: take the distance from a ``Tune`` in use. Under a
        sound that ignores ``Tune`` it is a leftover and says nothing."""
        if self._used_by(self.sound.value) is self.tune:
            fine = self._read_tune()[1]
            if fine != self._fine:
                self._fine = fine
                self._ours.clear()

    @property
    def is_enabled(self):
        return self._used_by(self.sound.value).is_enabled

    @property
    def value(self):
        param = self._used_by(self.sound.value)
        return param.value if param is self.transpose else self._read_tune()[0]

    @value.setter
    def value(self, semitones):
        self._keep_fine()
        used = self._used_by(self.sound.value)
        self._write(used, semitones)
        other = self.transpose if used is self.tune else self.tune
        if other.is_enabled:
            self._write(other, semitones)

    def carry_to(self, sound) -> None:
        """Hand the pad's pitch to the parameter ``sound`` uses, before the
        pad changes to it: what stands there is a leftover (Ableton's own
        kits keep a −6 st under their hi-hats)."""
        param = self._used_by(sound)
        self._keep_fine()
        if param is not self._used_by(self.sound.value) and param.is_enabled:
            self._write(param, self.value)


class DrumSynthSoundParam:
    """A Drum Synth's ``Sound Type`` and its nine model choosers dressed as
    one quantized ``DeviceParameter`` (ADR-575), so a pad's ``sound`` is
    written, read and watched through the same member path as every
    parameter. Its value is a place in ``drum_synth_models.SOUNDS``.

    A write sets the new type's model before the type, so the pad goes
    from the old sound straight to the new one, and leaves alone a chooser
    that already reads right. The pad keeps its pitch across it
    (:class:`DrumSynthPitchParam`)."""

    __slots__ = ("type_param", "model_params", "pitch")
    min = 0.0
    max = float(SOUND_MAX)
    is_quantized = True
    name = "Sound"

    def __init__(self, type_param, by_name: Dict[str, object]):
        self.type_param = type_param
        self.model_params = {
            chooser: by_name[chooser] for _label, chooser, _models in SOUND_TYPES if chooser in by_name
        }
        transpose, tune = by_name.get("Transpose"), by_name.get("Tune")
        #: The pad's pitch, or ``None`` on a Drum Synth that lists neither.
        self.pitch = None if transpose is None or tune is None else DrumSynthPitchParam(self, transpose, tune)

    @property
    def is_enabled(self):
        return self.type_param.is_enabled

    @property
    def value(self):
        sound_type = self.type_param.value
        model = self.model_params.get(model_param_name(sound_type))
        return None if model is None else sound_index(sound_type, model.value)

    @value.setter
    def value(self, v):
        sound_type, model = SOUNDS[int(v)]
        model_param = self.model_params.get(SOUND_TYPES[sound_type][1])
        if model_param is None:
            raise RuntimeError("no %r on this Drum Synth" % SOUND_TYPES[sound_type][1])
        if self.pitch is not None:
            self.pitch.carry_to(int(v))
        if model_param.value != model:
            model_param.value = model
        if self.type_param.value != sound_type:
            self.type_param.value = sound_type

    def _watched(self):
        return (self.type_param, *self.model_params.values())

    def add_value_listener(self, cb):
        for param in self._watched():
            param.add_value_listener(cb)

    def remove_value_listener(self, cb):
        for param in self._watched():
            param.remove_value_listener(cb)


class DrumSynthVoiceParam:
    """One of the controls a Drum Synth's sound has to itself, dressed as one
    ``DeviceParameter`` (ADR-575 addendum): ``voice1`` is a Kick 90x's
    Attack and a Snare TR's Snap. Which parameter it is follows the sound the
    device is playing; on a sound without one it reads ``None`` and refuses a
    write.

    It offers no listener of its own: :attr:`current` is the parameter to
    watch, and another one once the sound changes (``_watch_voices``)."""

    __slots__ = ("sound", "name", "by_sound", "is_quantized", "max")
    min = 0.0
    # A knob a macro holds refuses the write itself; what is read here at
    # resolve time would be another sound's answer later.
    is_enabled = True

    def __init__(self, sound: DrumSynthSoundParam, by_name: Dict[str, object], function: str):
        self.sound = sound
        self.name = function
        self.by_sound = tuple(by_name.get(name) for name in VOICE_PARAMS[function])
        self.is_quantized = function == "voiceMode"
        self.max = float(VOICE_MODE_MAX) if self.is_quantized else 1.0

    @property
    def current(self):
        """The parameter this is on the sound playing now, or ``None``."""
        sound = self.sound.value
        return None if sound is None else self.by_sound[sound]

    @property
    def value(self):
        param = self.current
        return None if param is None else param.value

    @value.setter
    def value(self, v):
        param = self.current
        if param is None:
            raise RuntimeError("the pad's sound has no %s" % self.name)
        param.value = min(v, param.max)


def first_instrument(devices):
    """``(device, class_name)`` of the first instrument on the chain —
    bound or not — or ``None`` when the chain carries only effects.
    Effects are skipped in either direction: a MIDI effect may sit
    before the instrument, audio effects (Eq8 …) after it. The census
    counts every class; only ``BOUND_CLASSES`` become members."""
    for dev in devices:
        cls = _safe_class_name(dev)
        if cls in BOUND_CLASSES or cls == INSTRUMENT_RACK_CLASS_NAME or _is_instrument(dev):
            return dev, cls
    return None


def pad_color(pad) -> Optional[int]:
    """``DrumPad.chains[0].color`` — the RGB int Live paints the pad and
    its chain with; ``None`` when there is no chain or no colour."""
    try:
        chains = pad.chains
        chain = chains[0] if chains else None
        if chain is None:
            return None
        color = chain.color
    except _LOM_ERRORS + (IndexError, TypeError):
        return None
    try:
        value = int(color)
    except (TypeError, ValueError):
        return None
    return value if 0 <= value <= 0xFFFFFF else None


def pad_name(pad) -> str:
    """``DrumPad.name`` — the chain's name on a populated pad ("Kick
    Plastic 90s Heavy Rock", measured), capped for the wire."""
    try:
        name = pad.name
    except _LOM_ERRORS:
        return ""
    if not isinstance(name, str):
        return ""
    return name.strip()[:PAD_NAME_MAX]


def instrument_name(device, limit: int = PAD_NAME_MAX) -> str:
    """The pad instrument's own name, capped for the wire (ADR-439). A Drum
    Sampler is named after its sample's file stem and Live renames it when a
    swap changes the sample, while the chain (``DrumPad.name``) keeps the old
    name through a Swap All (a pad's own swap button renames the chain too) — so
    this is what a pad label reads.
    The census caps at ``PAD_NAME_MAX``; a swap's before/after comparison
    passes a longer ``limit`` so two long stems sharing a prefix still differ."""
    try:
        name = device.name
    except _LOM_ERRORS:
        return ""
    if not isinstance(name, str):
        return ""
    return name.strip()[:limit]


# The names Live gives a Drum Sampler and a Simpler before they hold a sample.
# Once one loads a file the device is named after it (measured on the Plymouth
# kit, 2026-09-15), so a pad whose instrument still reads one keeps its chain's.
SAMPLE_PAD_DEFAULT_NAMES = {
    "DrumCell": "Drum Sampler",
    "OriginalSimpler": "Simpler",
}


def pad_label(pad, found) -> str:
    """The name a pad's tile shows (ADR-439). On a Drum Sampler or Simpler pad
    — the two classes Live's similar-sound swap bar serves — the instrument's
    own name, because Live's Swap All renames the instrument and leaves the
    chain's (``DrumPad.name``) on the old sample (a pad's own swap button renames
    both): on the Plymouth kit pad 38's chain
    read ``Snare-SessionDry-Stick-Hit-Soft`` while its Drum Sampler read
    ``…-Hit-Medium``. Every other pad keeps the chain's name: an Operator or
    plug-in instrument is named after the device, not the sound, and a Sampler
    pad's swap is unmeasured (ADR-439 open question 4). ``found`` is
    :func:`first_instrument`'s answer for the pad."""
    if found is not None:
        device, cls = found
        default = SAMPLE_PAD_DEFAULT_NAMES.get(cls)
        if default is not None:
            name = instrument_name(device)
            if name and name != default:
                return name
    return pad_name(pad)


def index_params(device) -> Dict[str, object]:
    out: Dict[str, object] = {}
    try:
        params = list(device.parameters or ())
    except _LOM_ERRORS:
        return out
    for p in params:
        try:
            name = p.name
        except _LOM_ERRORS:
            continue
        if name not in out:
            out[name] = p
    return out


def make_member(param, note: int, cls: str, pname: str, semitone_macro: bool = False) -> _Member:
    def _read(attr, default):
        try:
            return getattr(param, attr)
        except _LOM_ERRORS:
            return default
    lo = _float_or_none(_read("min", 0.0))
    hi = _float_or_none(_read("max", 1.0))
    if lo is None:
        lo = 0.0
    if hi is None:
        hi = 1.0
    return _Member(
        param, note, cls, pname, lo, hi,
        bool(_read("is_quantized", False)),
        bool(_read("is_enabled", True)),
        semitone_macro=semitone_macro,
    )


# --- the kit walk -----------------------------------------------------------


@dataclass
class PadWalk:
    """What one walk of a Drum Rack's pads found (:func:`build_members`)."""

    #: function name → its member parameters (every fixed function keyed,
    #: empty when the kit has none; rack-macro functions added by name).
    members: Dict[str, List[_Member]]
    #: ``macro.<name>`` → its function, in the order the pad racks list them.
    macro_functions: Dict[str, VirtualMacro] = field(default_factory=dict)
    #: The pad racks' transpose macro name, when a pad rack carries one.
    pitch_macro: Optional[str] = None
    #: function name → bound parameter names a pad did not list.
    missing: Dict[str, int] = field(default_factory=dict)
    member_pads: int = 0
    pad_count: int = 0
    pad_classes: Dict[str, int] = field(default_factory=dict)
    #: The census's pad rows: ``{note, name, class, color}`` per pad with a chain.
    pad_list: List[Dict[str, object]] = field(default_factory=list)
    #: Sample pads' instruments, whose ``name`` a swap renames (ADR-439).
    instruments: List[object] = field(default_factory=list)


def build_members(device, device_path: str, warn: Callable[[str, str], None]) -> PadWalk:
    """Walk every pad of the Drum Rack ``device`` once: the census rows and
    every pad's member parameters by class and name. Pads whose first
    instrument has no binding (Operator, a plug-in, …) are non-members; a
    nested Instrument Rack's members are its named macros. Reads only;
    ``warn(key, message)`` takes a refused ``drum_pads`` read."""
    members: Dict[str, List[_Member]] = {name: [] for name in FUNCTIONS}
    macro_functions: Dict[str, VirtualMacro] = {}
    pitch_macro: Optional[str] = None
    missing: Dict[str, int] = {}
    member_pads = 0
    pad_count = 0
    pad_classes: Dict[str, int] = {}
    try:
        pads = list(device.drum_pads or ())
    except _LOM_ERRORS as e:
        warn("drum_pads", "drum_pads read raised: %s" % e)
        pads = []
    pad_list: List[Dict[str, object]] = []
    instruments: list[object] = []
    for pad in pads:
        devices = pad_devices(pad)
        if devices is None:
            continue
        pad_count += 1
        try:
            note = int(pad.note)
        except _LOM_ERRORS + (ValueError,):
            note = -1
        found = first_instrument(devices)
        if found is not None and found[1] in SAMPLE_PAD_DEFAULT_NAMES:
            instruments.append(found[0])
        if note >= 0:
            pad_list.append({
                "note": note,
                # A sample pad's instrument name, not its chain's
                # (ADR-439): a swap renames the one and not the other.
                "name": pad_label(pad, found),
                "class": found[1] if found is not None else None,
                # The chain's colour as Live paints the pad (RGB int, the
                # track-colour convention), or None — measured 2026-09-08:
                # ``chains[0].color`` 8754719 = #85961f on the Croydon kit.
                "color": pad_color(pad),
            })
            # The pad's own mixer strip, whatever its instrument.
            chain_volume = pad_chain_volume(pad)
            if chain_volume is not None:
                members["chainVolume"].append(make_member(
                    chain_volume, note, PAD_CHAIN_CLASS_NAME, CHAIN_VOLUME_NAME,
                ))
            members["chainMute"].append(make_member(
                PadMuteParam(pad), note, PAD_CHAIN_CLASS_NAME, PAD_MUTE_NAME,
            ))
        if found is None:
            continue
        inst, cls = found
        pad_classes[cls] = pad_classes.get(cls, 0) + 1
        if cls == INSTRUMENT_RACK_CLASS_NAME:
            # A nested rack's members are its named macros: one
            # ``macro.<name>`` function per name, discovered in the
            # rack's own order, the first pad's rack setting the order
            # for the kit — and its transpose-named macro, if any, is
            # the pad's ``pitch`` member in semitones.
            counted, pitch_name = resolve_rack_macros(inst, note, members, macro_functions)
            # ``gain`` is the exception to "a nested rack's members are
            # its macros": the pad's level is its CHAIN volume, not a
            # macro the kit may or may not carry (2026-09-08). A kit
            # whose racks happen to name a macro "Volume" still gets
            # that macro as its own ``macro.Volume`` control — this is
            # a different knob and does not collide.
            chain_volume = pad_chain_volume(pad)
            if chain_volume is not None:
                members["gain"].append(make_member(
                    chain_volume, note, INSTRUMENT_RACK_CLASS_NAME, CHAIN_VOLUME_NAME,
                ))
                counted = True
            if counted:
                member_pads += 1
            if pitch_name is not None and pitch_macro is None:
                pitch_macro = pitch_name
            continue
        if cls not in BOUND_CLASSES:
            continue
        by_name = None
        counted = False
        for fn in FUNCTIONS.values():
            names = fn.bindings.get(cls)
            if not names:
                continue
            if by_name is None:
                by_name = index_params(inst)
            for pname in names:
                param = by_name.get(pname)
                if param is None:
                    missing[fn.name] = missing.get(fn.name, 0) + 1
                    logger.debug(
                        "DrumVirtualMacroComponent: %s: %s on pad %d has no parameter "
                        "named %r (section never enabled?); skipping that member",
                        device_path, cls, note, pname,
                    )
                    continue
                members[fn.name].append(make_member(param, note, cls, pname))
                counted = True
        if cls == DRUM_SYNTH_CLASS_NAME and note >= 0:
            if by_name is None:
                by_name = index_params(inst)
            type_param = by_name.get(SOUND_TYPE_PARAM)
            if type_param is not None:
                sound = DrumSynthSoundParam(type_param, by_name)
                members["sound"].append(make_member(sound, note, cls, sound.name))
                for function in VOICE_FUNCTIONS:
                    voice = DrumSynthVoiceParam(sound, by_name, function)
                    members[function].append(make_member(voice, note, cls, voice.name))
                if sound.pitch is not None:
                    members["pitch"].append(make_member(sound.pitch, note, cls, sound.pitch.name))
                    counted = True
        if counted:
            member_pads += 1
    return PadWalk(
        members=members, macro_functions=macro_functions, pitch_macro=pitch_macro,
        missing=missing, member_pads=member_pads, pad_count=pad_count,
        pad_classes=pad_classes, pad_list=pad_list, instruments=instruments,
    )


def resolve_rack_macros(
rack, note: int, members: Dict[str, List[_Member]],
    macro_functions: Dict[str, VirtualMacro],
) -> Tuple[bool, Optional[str]]:
    """Add one pad rack's named macros to ``members`` (and any name not
    seen yet to ``macro_functions``); its first transpose-named macro
    (:data:`PITCH_MACRO_NAMES`) also joins ``members["pitch"]`` as a
    semitone member. Returns ``(contributed a member, pitch macro name
    or None)``. ``Device On`` and ``Chain Selector`` are skipped by
    name; at most :data:`MACRO_SLOTS` macros count; a default-named
    macro is not a control."""
    try:
        params = list(rack.parameters or ())
    except _LOM_ERRORS:
        return False, None
    counted = False
    pitch_name: Optional[str] = None
    slots = 0
    for p in params:
        if slots >= MACRO_SLOTS:
            break
        try:
            name = p.name
        except _LOM_ERRORS:
            continue
        if name in RACK_NON_MACRO_PARAMS:
            continue
        slots += 1
        if is_empty_macro_name(name):
            continue
        key = MACRO_FUNCTION_PREFIX + name
        fn = macro_functions.get(key)
        if fn is None:
            fn = macro_functions[key] = macro_function(name)
        member = make_member(p, note, INSTRUMENT_RACK_CLASS_NAME, name)
        members.setdefault(key, []).append(member)
        counted = True
        if pitch_name is None and is_pitch_macro_name(name):
            pitch_name = name
            members["pitch"].append(
                make_member(p, note, INSTRUMENT_RACK_CLASS_NAME, name, semitone_macro=True),
            )
    return counted, pitch_name
