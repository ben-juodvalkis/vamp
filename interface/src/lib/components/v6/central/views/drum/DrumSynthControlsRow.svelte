<script lang="ts">
  /**
   * DrumSynthControlsRow — the `drumsynth` profile's row: a kit of Drum
   * Synths (ADR-574), and one Drum Synth on a track of its own
   * (`DrumSynthCentralView`).
   *
   * A dumb row, the shape the DrumCell, Simpler and Sampler rows have: it
   * takes values, states and badges and reports a write; the parent
   * decides what a write means (the kit, or the held pads).
   *
   * The face is the same whatever the pads play (ADR-575): Kit (Trnsp the
   * full-height box, then the view's Gain, the same Kit columns every Drum
   * Rack kit draws first) · Decay / Color (one pad, decay across
   * and color up) · Mod (how far the pad's mod source moves its level and
   * its timbre) · Sound. Every one of Drum Synth's 25 sounds has the first
   * six, so nothing moves or goes dead when a sound changes. A Drum Synth
   * has no filter, so the view's Filter pad is not drawn. Trnsp is the
   * pitch of any of them: Live gives some sounds a Transpose and the rest a
   * Tune, and the surface moves the one the pad's sound has.
   *
   * With ONE sound in front of the hand (`single`: a Drum Synth on a track,
   * or one pad held or latched) the row also draws what that sound has to
   * itself, under its name: a kick's Click, a hat's Attack, Noise and Mode
   * (`drumSynthVoice`, up to three knobs and a switch). The Decay / Color
   * pad gives up a column for them, so every other control stays where the
   * hand knows it; a sound with nothing of its own (Rim TR, the cymbals)
   * leaves the pad its width.
   *
   * Sound is two buttons, and ONE pad's: the held pad's, else the pad
   * selected in Live, which the header names. A tap on Type steps to the
   * next type (Kick, Snare, Rim Shot …), a tap on Model to the type's next
   * model; both go round. Which sound that is, the parent decides.
   */
  import DeviceXY from '../../../device-panel/DeviceXY.svelte';
  import DeviceSlider from '../../../device-panel/DeviceSlider.svelte';
  import VmSlot from './VmSlot.svelte';
  import type { Snippet } from 'svelte';
  import FaceGrid from '../../FaceGrid.svelte';
  import FaceSection from '../../FaceSection.svelte';
  import FaceSeam from '../../FaceSeam.svelte';
  import PanelEyebrow from '../panel/PanelEyebrow.svelte';
  import {
    DRUM_SYNTH_PITCH_RANGE,
    DRUM_SYNTH_VOICE_KNOBS,
    combineVmStates,
    drumSynthSound,
    drumSynthVoice,
    vmStateAcceptsWrites,
    type DrumSynthRowControl,
    type DrumSynthRowSlot,
    type VmState
  } from '$lib/services/drumVirtualMacros';
  import type { DeviceColorScheme } from '$lib/config/devicePresets';
  import { glyphForName } from '$lib/config/controlGlyphMap';
  import { press } from '$lib/actions';

  interface Props {
    /** `t` for the knobs and the pad, semitones for pitch, the index for the sound. A missing entry shows the control at rest. */
    values: Partial<Record<DrumSynthRowControl, number>>;
    /** Per control; a missing entry is `live`. */
    states?: Partial<Record<DrumSynthRowControl, VmState>>;
    /** Per slot: the "held by macro" text, or nothing. */
    badges?: Partial<Record<DrumSynthRowSlot, string | null>>;
    color: DeviceColorScheme;
    onWrite: (control: DrumSynthRowControl, value: number) => void;
    /** The view's Gain: a knob (`gain(true)`) in the middle of its column, as on a Simpler kit, Trnsp the full-height column beside. */
    gain?: Snippet<[knob?: boolean]>;
    /** The first section's name: "Kit", or "Global" on a single Drum Synth. */
    kitTitle?: string;
    /** One sound is in front of the hand: draw what it has to itself too. */
    single?: boolean;
    /** The label of the pad the Sound buttons are for, where its tile has one. */
    soundPad?: string;
    /** A tap on Type or Model: that part of the pad's sound steps to the next. */
    onStepSound?: (part: 'type' | 'model') => void;
  }

  let { values, states = {}, badges = {}, color, onWrite, gain, kitTitle = 'Kit', single = false, soundPad = '', onStepSound }: Props = $props();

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
  let shapeState = $derived(combineVmStates(stateOf('decay'), stateOf('color')));
  let volModState = $derived(stateOf('volMod'));
  let timbreModState = $derived(stateOf('timbreMod'));

  let sound = $derived(drumSynthSound(values.sound));
  let soundState = $derived(stateOf('sound'));
  function stepSound(part: 'type' | 'model') {
    if (sound && vmStateAcceptsWrites(soundState)) onStepSound?.(part);
  }

  let own = $derived(single ? drumSynthVoice(sound) : null);
  let mode = $derived(own?.mode ?? null);
  let modeIndex = $derived(t('voiceMode', 0));
  // Off / On is a switch, lit while on; any other choice steps, as Type and Model do.
  let modeSwitch = $derived(mode?.options[0] === 'Off');
  function stepMode() {
    if (mode) write('voiceMode', (modeIndex + 1) % mode.options.length);
  }
</script>

<FaceGrid sections={own ? [2, 2, 1, 1, 2] : [2, 3, 1, 2]} class="vm-drumsynth-row">
  <FaceSection span={2}>
    {#snippet head()}<PanelEyebrow title={kitTitle} color={color.primary} />{/snippet}
    <div class="kit-split face-span-all">
      <div class="ds-col">
        <!-- Trnsp, Transpose or Tune by the pad's sound, on ±24 (the samplers' is ±48). -->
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
      </div>
    </div>
  </FaceSection>
  <FaceSeam ink={color.primary} />
  <FaceSection span={own ? 2 : 3}>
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
  {#if own && sound}
    <FaceSeam ink={color.primary} />
    <FaceSection span={1} data-vm-own={sound.name}>
      {#snippet head()}<PanelEyebrow title={sound?.name ?? ''} color={color.primary} />{/snippet}
      <div class="ds-col">
        <!-- Keyed by parameter: another sound's knob is another knob, not this one moved. -->
        {#each own.knobs as knob, i (knob.param)}
          {@const control = DRUM_SYNTH_VOICE_KNOBS[i]}
          <VmSlot state={stateOf(control)} class="flex-1 flex flex-col" fn={control}>
            <DeviceSlider
              value={t(control, knob.bipolar ? 0.5 : 0)}
              labelOrientation="horizontal"
              title={knob.label}
              face="knob"
              knobSize="m"
              knobFit
              icon={glyphForName(knob.label)}
              {color}
              centerOrigin={knob.bipolar}
              centerValue={knob.bipolar ? 0.5 : undefined}
              isGhost={stateOf(control) === 'none'}
              onInteraction={(value) => write(control, value)}
            />
          </VmSlot>
        {/each}
        {#if mode}
          <VmSlot state={stateOf('voiceMode')} class="ds-mode" fn="voiceMode">
            {#if modeSwitch}
              <button
                type="button"
                class="physical-button btn-toggle ds-lock"
                class:active={modeIndex === 1}
                aria-pressed={modeIndex === 1}
                use:press={{ onPress: stepMode }}>{mode.label}</button
              >
            {:else}
              <button
                type="button"
                class="btn-action ds-step"
                data-layout-box
                aria-label="{mode.label}: {mode.options[modeIndex] ?? 'none'}"
                use:press={{ onPress: stepMode }}
              >
                <span class="ds-step-name">{mode.label}</span>
                <span class="ds-step-value">{mode.options[modeIndex] ?? '—'}</span>
              </button>
            {/if}
          </VmSlot>
        {/if}
      </div>
    </FaceSection>
  {/if}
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
    <VmSlot state={soundState} class="ds-col face-span-all" fn="sound">
      <div class="ds-step-cell">
        <button
          type="button"
          class="btn-action ds-step"
          data-layout-box
          aria-label="Type: {sound?.type ?? 'none'}"
          use:press={{ onPress: () => stepSound('type') }}
        >
          <span class="ds-step-name">Type</span>
          <span class="ds-step-value">{sound?.type ?? '—'}</span>
        </button>
      </div>
      <div class="ds-step-cell">
        <button
          type="button"
          class="btn-action ds-step"
          data-layout-box
          aria-label="Model: {sound?.name ?? 'none'}"
          use:press={{ onPress: () => stepSound('model') }}
        >
          <span class="ds-step-name">Model</span>
          <span class="ds-step-value">{sound?.short ?? '—'}</span>
        </button>
      </div>
    </VmSlot>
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
  .ds-col,
  :global(.vm-slot.ds-col) {
    display: flex;
    flex-direction: column;
    gap: var(--central-gap);
    min-width: 0;
    min-height: 0;
  }
  .ds-col > :global(*),
  :global(.vm-slot.ds-col > *) {
    flex: 1 1 0;
    min-height: 0;
    min-width: 0;
  }

  /* A sound's own switch, under its knobs: one touch row. */
  :global(.ds-col > .vm-slot.ds-mode) {
    flex: 0 0 var(--height-touch);
    container-type: size;
  }
  .ds-lock {
    width: 100%;
    height: 100%;
    font-size: 14px;
    font-weight: 600;
  }

  /* Type over Model, round: the Clip view's one-shots. The button fills
     its cell, so the whole cell answers, and DRAWS the largest circle the
     cell holds. */
  .ds-step-cell {
    container-type: size;
  }
  .ds-step {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    width: 100%;
    height: 100%;
    cursor: pointer;
  }
  .ds-step::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: min(100cqw, 100cqh);
    height: min(100cqw, 100cqh);
    transform: translate(-50%, -50%);
    border-radius: 9999px;
    background: var(--surface-well);
    z-index: -1;
  }
  .ds-step:hover::before {
    background: var(--secondary);
  }
  .ds-step:active {
    transform: scale(0.96);
  }
  .ds-step-name {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.1;
    color: var(--label);
  }
  /* Sized to the circle, so "Percussion", the longest, stays inside it. */
  .ds-step-value {
    white-space: nowrap;
    font-size: clamp(0.8125rem, 15cqmin, 1.5rem);
    font-weight: 600;
    line-height: 1.1;
    color: var(--value);
  }
  /* Too short a cell for a word in a circle (a held pad on a small iPad):
     a pill, the Clip view's own answer. */
  @container (height < 84px) {
    .ds-step::before {
      width: 100cqw;
      height: 100cqh;
    }
  }
</style>
