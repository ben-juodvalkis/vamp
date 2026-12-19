<script lang="ts">
  /**
   * DrumSynthControlsRow — the `drumsynth` profile's row: a kit of Drum
   * Synths (ADR-574).
   *
   * A dumb row, the shape the DrumCell, Simpler and Sampler rows have: it
   * takes values, states and badges and reports a write; the parent
   * decides what a write means (the kit, or the held pads).
   *
   * The face is the same whatever the pads play (ADR-575): Kit (Trnsp the
   * full-height box, then the view's Gain over Tune, the same Kit columns
   * every Drum Rack kit draws first) · Decay / Color (one pad, decay across
   * and color up) · Mod (how far the pad's mod source moves its level and
   * its timbre) · Sound. Every one of Drum Synth's 25 sounds has the first
   * seven, so nothing moves or goes dead when a sound changes. A Drum Synth
   * has no filter, so the view's Filter pad is not drawn. The knobs a sound
   * has to itself (a kick's Click, a hat's Noise) are Live's.
   *
   * Sound is one button, and ONE pad's: the held pad's, else the pad
   * selected in Live, which its header names. A tap opens every sound, a
   * column a type.
   */
  import DeviceXY from '../../../device-panel/DeviceXY.svelte';
  import DeviceSlider from '../../../device-panel/DeviceSlider.svelte';
  import VmSlot from './VmSlot.svelte';
  import type { Snippet } from 'svelte';
  import FaceGrid from '../../FaceGrid.svelte';
  import FaceSection from '../../FaceSection.svelte';
  import FaceSeam from '../../FaceSeam.svelte';
  import ChoicePicker from '../../ChoicePicker.svelte';
  import PanelEyebrow from '../panel/PanelEyebrow.svelte';
  import {
    DRUM_SYNTH_PITCH_RANGE,
    DRUM_SYNTH_SOUNDS,
    DRUM_SYNTH_TYPES,
    combineVmStates,
    drumSynthSound,
    vmStateAcceptsWrites,
    type DrumSynthRowControl,
    type DrumSynthRowSlot,
    type VmState
  } from '$lib/services/drumVirtualMacros';
  import type { DeviceColorScheme } from '$lib/config/devicePresets';

  const SOUND_NAMES = DRUM_SYNTH_SOUNDS.map((sound) => sound.short);
  const SOUND_GROUPS = DRUM_SYNTH_TYPES.map((type) => ({ label: type.name, count: type.models.length }));

  interface Props {
    /** `t` for the knobs and the pad, semitones for pitch, the index for the sound. A missing entry shows the control at rest. */
    values: Partial<Record<DrumSynthRowControl, number>>;
    /** Per control; a missing entry is `live`. */
    states?: Partial<Record<DrumSynthRowControl, VmState>>;
    /** Per slot: the "held by macro" text, or nothing. */
    badges?: Partial<Record<DrumSynthRowSlot, string | null>>;
    color: DeviceColorScheme;
    onWrite: (control: DrumSynthRowControl, value: number) => void;
    /** The view's Gain: a knob over Tune (`gain(true)`), Trnsp the full-height column beside. */
    gain?: Snippet<[knob?: boolean]>;
    /** Tune's size, the view's Gain's: the Kit column's knobs are one size. */
    knobSize?: 'm' | 'l';
    /** The label of the pad the Sound button is for, where its tile has one. */
    soundPad?: string;
  }

  let { values, states = {}, badges = {}, color, onWrite, gain, knobSize = 'l', soundPad = '' }: Props = $props();

  function t(control: DrumSynthRowControl, atRest: number): number {
    const v = values[control];
    return typeof v === 'number' && Number.isFinite(v) ? v : atRest;
  }
  function stateOf(control: DrumSynthRowControl): VmState {
    return states[control] ?? 'live';
  }
  function write(control: DrumSynthRowControl, value: number) {
    if (!vmStateAcceptsWrites(stateOf(control))) return;
    onWrite(control, value);
  }

  let pitchState = $derived(stateOf('pitch'));
  let tuneState = $derived(stateOf('tune'));
  let shapeState = $derived(combineVmStates(stateOf('decay'), stateOf('color')));
  let volModState = $derived(stateOf('volMod'));
  let timbreModState = $derived(stateOf('timbreMod'));

  let sound = $derived(drumSynthSound(values.sound));
  let soundState = $derived(stateOf('sound'));
</script>

<FaceGrid sections={[2, 3, 1, 2]} class="vm-drumsynth-row">
  <FaceSection span={2}>
    {#snippet head()}<PanelEyebrow title="Kit" color={color.primary} />{/snippet}
    <div class="kit-split face-span-all">
      <div class="ds-col">
        <!-- Trnsp, on Drum Synth's own ±24 (the samplers' is ±48). -->
        <VmSlot state={pitchState} class="flex-1 flex flex-col" fn="pitch" badge={badges.pitch}>
          <DeviceSlider
            value={t('pitch', 0)}
            labelOrientation="horizontal"
            title="Trnsp"
            icon="transpose"
            {color}
            min={-DRUM_SYNTH_PITCH_RANGE}
            max={DRUM_SYNTH_PITCH_RANGE}
            centerOrigin={true}
            discrete
            centerValue={0}
            isGhost={pitchState === 'none'}
            onInteraction={(value) => write('pitch', Math.round(value))}
          />
        </VmSlot>
      </div>
      <div class="ds-col">
        {#if gain}{@render gain(true)}{/if}
        <!-- Tune: fine tuning either side of the pad's Transpose, at rest in the middle. -->
        <VmSlot state={tuneState} class="flex-1 flex flex-col" fn="tune" badge={badges.tune}>
          <DeviceSlider
            value={t('tune', 0.5)}
            labelOrientation="horizontal"
            title="Tune"
            face="knob"
            {knobSize}
            icon="tune"
            {color}
            centerOrigin={true}
            centerValue={0.5}
            isGhost={tuneState === 'none'}
            onInteraction={(value) => write('tune', value)}
          />
        </VmSlot>
      </div>
    </div>
  </FaceSection>
  <FaceSeam ink={color.primary} />
  <FaceSection span={3}>
    {#snippet head()}<PanelEyebrow title="Decay / Color" color={color.primary} />{/snippet}
    <VmSlot state={shapeState} class="face-span-all min-w-0" fn="decay|color" badge={badges.shape}>
      <DeviceXY
        xValue={t('decay', 0.3)}
        yValue={t('color', 0.3)}
        title="Shape"
        icon="shape"
        onInteraction={(x, y) => {
          write('decay', x);
          write('color', y);
        }}
        {color}
        isGhost={shapeState === 'none'}
      />
    </VmSlot>
  </FaceSection>
  <FaceSeam ink={color.primary} />
  <FaceSection span={1}>
    {#snippet head()}<PanelEyebrow title="Mod" color={color.primary} />{/snippet}
    <div class="ds-col">
      <VmSlot state={volModState} class="flex-1 flex flex-col" fn="volMod" badge={badges.volMod} badgeAt="edge">
        <DeviceSlider
          value={t('volMod', 0.25)}
          labelOrientation="horizontal"
          title="Vol"
          face="knob"
          knobSize="m"
          knobFit
          icon="velocity"
          {color}
          isGhost={volModState === 'none'}
          onInteraction={(value) => write('volMod', value)}
        />
      </VmSlot>
      <VmSlot state={timbreModState} class="flex-1 flex flex-col" fn="timbreMod" badge={badges.timbreMod} badgeAt="edge">
        <DeviceSlider
          value={t('timbreMod', 0.5)}
          labelOrientation="horizontal"
          title="Timbre"
          face="knob"
          knobSize="m"
          knobFit
          icon="tone"
          {color}
          centerOrigin={true}
          centerValue={0.5}
          isGhost={timbreModState === 'none'}
          onInteraction={(value) => write('timbreMod', value)}
        />
      </VmSlot>
    </div>
  </FaceSection>
  <FaceSeam ink={color.primary} />
  <FaceSection span={2}>
    {#snippet head()}<PanelEyebrow title={soundPad ? `Sound · ${soundPad}` : 'Sound'} color={color.primary} />{/snippet}
    <!-- Not a VmSlot: the picker opens over its nearest positioned ancestor,
         which has to be the view. -->
    <div class="ds-sound face-span-all" data-vm-function="sound" data-vm-state={soundState}>
      <ChoicePicker
        options={SOUND_NAMES}
        groups={SOUND_GROUPS}
        selected={sound ? values.sound : undefined}
        onSelect={(index) => write('sound', index)}
        label={soundPad ? `Sound for ${soundPad}` : 'Sound'}
        caption={sound?.type}
        tint={color.primary}
        ghost={soundState === 'none'}
      />
    </div>
  </FaceSection>
</FaceGrid>

<style>
  /* The kit's two columns, Trnsp narrower so the knob column holds a large
     knob: the same split the DrumCell, Simpler and Sampler rows draw, so
     Gain and Trnsp sit on the same pixels whichever kit is loaded. */
  .kit-split {
    display: grid;
    grid-template-columns: minmax(0, 0.75fr) minmax(0, 1.25fr);
    gap: var(--central-gap);
    min-width: 0;
    min-height: 0;
  }
  /* A column of controls sharing its height evenly. */
  .ds-col {
    display: flex;
    flex-direction: column;
    gap: var(--central-gap);
    min-width: 0;
    min-height: 0;
  }
  .ds-col > :global(*) {
    flex: 1 1 0;
    min-height: 0;
    min-width: 0;
  }

  /* The Sound button fills its section: the type small over the model. */
  .ds-sound {
    --picker-h: 100%;
    --picker-value-size: 1.5rem;
    --picker-caption-size: 1rem;
  }
</style>
