<script lang="ts">
  /**
   * Drum Synth Central View — the Drum Synth row (`DrumSynthControlsRow`,
   * ADR-574, ADR-575) on one Drum Synth that sits on a track, not on a
   * pad: the same controls on the same cells as a kit of them, with "Kit"
   * reading "Global".
   *
   * A kit's row goes through the surface; this one reads and writes Live's
   * own parameters by NAME, as the single Sampler's view does. Trnsp is the
   * one of `Transpose` and `Tune` the sound is pitched by, -24..24 over
   * either's whole range. Only that one is written while the slider moves
   * (Live keeps an undo step per unbroken run on one parameter, so two in
   * turn would bury the undo list); a tap on Type or Model hands the pitch
   * to the other one when the next sound uses it, so Trnsp stays put.
   *
   * One sound is always in front of the hand here, so its own knobs and
   * switch are always drawn (the row's `single`).
   *
   * A tap sets the new type's model before the type, so the sound goes from
   * the old one straight to the new.
   */
  import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
  import type { InstrumentInfo } from '$lib/services/instrumentService';
  import {
    DRUM_SYNTH_PITCH_RANGE,
    DRUM_SYNTH_SOUNDS,
    DRUM_SYNTH_TYPES,
    DRUM_SYNTH_VOICE_KNOBS,
    drumSynthPitchParam,
    drumSynthSound,
    drumSynthSoundIndex,
    drumSynthStepper,
    drumSynthTune,
    drumSynthVoice,
    firstDrumSynthSound,
    type DrumSynthRowControl,
    type VmState
  } from '$lib/services/drumVirtualMacros';
  import { familyScheme } from '$lib/config/devicePresets';
  import { selectedTrackScheme } from '$lib/utils/selectedTrackInk';
  import DeviceSlider from '../../device-panel/DeviceSlider.svelte';
  import DeviceEmptyState from '../DeviceEmptyState.svelte';
  import { usePanelParams } from './panel/usePanelParams.svelte';
  import DrumSynthControlsRow from './drum/DrumSynthControlsRow.svelte';
  import VmSlot from './drum/VmSlot.svelte';

  interface Props {
    instrument?: InstrumentInfo | null;
  }

  let { instrument }: Props = $props();

  let device = $derived(selectedTrackStore.instrumentDevice(instrument));
  const params = usePanelParams(() => device);
  let ink = $derived(selectedTrackScheme() ?? familyScheme('rackVoice'));

  const SOUND_TYPE = 'Sound Type';
  const GAIN = 'Volume';
  /** The row's 0..1 controls, by the parameter each one is. */
  const AMOUNTS = { decay: 'Decay', color: 'Color', volMod: 'Vol Mod Amt', timbreMod: 'Timbre Mod Amt' } as const;
  type Amount = keyof typeof AMOUNTS;
  const AMOUNT_NAMES = Object.keys(AMOUNTS) as Amount[];

  let soundIndex = $derived.by(() => {
    const type = params.raw(SOUND_TYPE);
    const chooser = type === undefined ? undefined : DRUM_SYNTH_TYPES[Math.round(type)]?.modelParam;
    return drumSynthSoundIndex(type, chooser ? params.raw(chooser) : undefined);
  });
  let pitchParam = $derived(drumSynthPitchParam(drumSynthSound(soundIndex)));
  let pitch = $derived.by(() => {
    const t = params.unit(pitchParam);
    return t === undefined ? undefined : Math.round(t * 2 * DRUM_SYNTH_PITCH_RANGE - DRUM_SYNTH_PITCH_RANGE);
  });

  const stateOf = (name: string | undefined): VmState => (name !== undefined && params.has(name) ? 'live' : 'none');
  let voice = $derived(drumSynthVoice(drumSynthSound(soundIndex)));
  const knobParam = (i: number) => voice?.knobs[i]?.param;
  let values = $derived({
    ...Object.fromEntries(DRUM_SYNTH_VOICE_KNOBS.map((c, i) => [c, params.unit(knobParam(i) ?? '')])),
    voiceMode: voice?.mode ? params.raw(voice.mode.param) : undefined,
    ...Object.fromEntries(AMOUNT_NAMES.map((c) => [c, params.unit(AMOUNTS[c])])),
    pitch,
    sound: soundIndex ?? undefined
  } as Partial<Record<DrumSynthRowControl, number>>);
  let states = $derived({
    ...Object.fromEntries(DRUM_SYNTH_VOICE_KNOBS.map((c, i) => [c, stateOf(knobParam(i))])),
    voiceMode: stateOf(voice?.mode?.param),
    ...Object.fromEntries(AMOUNT_NAMES.map((c) => [c, stateOf(AMOUNTS[c])])),
    pitch: stateOf(pitchParam),
    sound: soundIndex === null ? 'none' : 'live'
  } as Record<DrumSynthRowControl, VmState>);

  const tuneFor = drumSynthTune();
  function writePitch(name: 'Transpose' | 'Tune', semitones: number) {
    // Asked for a Transpose too, so a Tune being left behind keeps its place.
    const tune = tuneFor(device?.devicePath ?? '', semitones, pitchParam === 'Tune' ? (params.unit('Tune') ?? null) : null);
    params.writeUnit(name, name === 'Tune' ? tune : (semitones + DRUM_SYNTH_PITCH_RANGE) / (2 * DRUM_SYNTH_PITCH_RANGE));
  }
  function write(control: DrumSynthRowControl, value: number) {
    if (control === 'pitch') writePitch(pitchParam, value);
    else if (control === 'voiceMode') {
      if (voice?.mode) params.write(voice.mode.param, value);
    } else if (control === 'voice1' || control === 'voice2' || control === 'voice3') {
      const name = knobParam(DRUM_SYNTH_VOICE_KNOBS.indexOf(control));
      if (name) params.writeUnit(name, value);
    } else if (control !== 'sound') params.writeUnit(AMOUNTS[control], value);
  }

  const nextSound = drumSynthStepper();
  function stepSound(part: 'type' | 'model') {
    const next = nextSound(device?.devicePath ?? '', soundIndex, part);
    if (next === null) return;
    const sound = DRUM_SYNTH_SOUNDS[next];
    const nextPitchParam = drumSynthPitchParam(sound);
    if (nextPitchParam !== pitchParam && pitch !== undefined) writePitch(nextPitchParam, pitch);
    const { modelParam } = DRUM_SYNTH_TYPES[sound.typeIndex];
    const model = next - firstDrumSynthSound(sound.typeIndex);
    if (params.raw(modelParam) !== model) params.write(modelParam, model);
    if (params.raw(SOUND_TYPE) !== sound.typeIndex) params.write(SOUND_TYPE, sound.typeIndex);
  }
</script>

{#snippet gainSlot(knob = false)}
  <VmSlot state={stateOf(GAIN)} class="flex-1 flex flex-col" fn="gain">
    <DeviceSlider
      value={params.unit(GAIN) ?? 0.5}
      labelOrientation="horizontal"
      title="Gain"
      icon="gain"
      face={knob ? 'knob' : 'slider'}
      knobSize="l"
      color={ink}
      isGhost={!params.has(GAIN)}
      onInteraction={(value) => params.writeUnit(GAIN, value)}
    />
  </VmSlot>
{/snippet}

<div class="h-full w-full overflow-hidden relative">
  {#if instrument && device}
    <DrumSynthControlsRow
      {values}
      {states}
      color={ink}
      kitTitle="Global"
      single
      onWrite={write}
      onStepSound={stepSound}
      gain={gainSlot}
    />
  {:else}
    <DeviceEmptyState glyph="~" message="Load Drum Synth to access its controls" color={ink.primary} />
  {/if}
</div>
