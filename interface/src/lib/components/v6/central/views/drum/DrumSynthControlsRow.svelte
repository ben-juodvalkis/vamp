<script lang="ts">
  /**
   * DrumSynthControlsRow — the `drumsynth` profile's row: a kit of Drum
   * Synths (ADR-574).
   *
   * A dumb row, the shape the DrumCell, Simpler and Sampler rows have: it
   * takes values, states and badges and reports a write; the parent
   * decides what a write means (the kit, or the held pads).
   *
   * The face: Kit (Trnsp the full-height box, then the view's Gain over
   * Tune, the same Kit columns every Drum Rack kit draws first) · Decay /
   * Color (one pad, decay across and color up) · Mod (how far the pad's
   * mod source moves its level and its timbre) · Model. A Drum Synth has
   * no filter, so the view's Filter pad is not drawn.
   *
   * The Model section is ONE pad's: its type (Kick, Snare …), the model of
   * that type, and the knobs and switch that model owns, which differ from
   * pad to pad, so they have no kit value. With nothing held it says so;
   * hold or latch a pad and it is that pad's. The knobs' names come from
   * the pad's own type and model (`drumSynthModel`).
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
    DRUM_SYNTH_TYPE_NAMES,
    combineVmStates,
    drumSynthModel,
    drumSynthType,
    vmStateAcceptsWrites,
    type DrumSynthRowControl,
    type DrumSynthRowSlot,
    type VmState
  } from '$lib/services/drumVirtualMacros';
  import type { DeviceColorScheme } from '$lib/config/devicePresets';
  import { press } from '$lib/actions';

  const VOICES = ['voice1', 'voice2', 'voice3'] as const;

  interface Props {
    /** `t` for the knobs and the pad, semitones for pitch, the index for the type, model and switch. A missing entry shows the control at rest. */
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
    /** True while a pad is held or latched: the Model section is that pad's. */
    scoped?: boolean;
  }

  let { values, states = {}, badges = {}, color, onWrite, gain, knobSize = 'l', scoped = false }: Props = $props();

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

  // The held pad's own sound. Its type and model are indices into Live's
  // lists; unread (or a pad that is not a Drum Synth) they are undefined
  // and the section draws its choosers empty.
  let typeIndex = $derived(typeof values.synthType === 'number' ? Math.round(values.synthType) : undefined);
  let modelIndex = $derived(typeof values.synthModel === 'number' ? Math.round(values.synthModel) : undefined);
  let type = $derived(drumSynthType(typeIndex));
  let model = $derived(drumSynthModel(typeIndex, modelIndex));
  let typeState = $derived(stateOf('synthType'));
  let modeIndex = $derived(typeof values.voiceMode === 'number' ? Math.round(values.voiceMode) : -1);
</script>

<FaceGrid sections={[2, 2, 1, 3]} class="vm-drumsynth-row">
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
  <FaceSection span={2}>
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
  <FaceSection span={3}>
    {#snippet head()}<PanelEyebrow title="Model" color={color.primary} />{/snippet}
    {#if !scoped}
      <!-- Nothing held: a pad's sound is its own, so there is no kit value to show. -->
      <div class="ds-hint face-span-all" data-vm-synth="idle">
        <div class="ds-hint-title">Hold a pad</div>
        <div class="ds-hint-detail">for its type, model and the model's own controls</div>
      </div>
    {:else}
      <div class="ds-model face-span-all" data-vm-synth={model?.name ?? 'unread'}>
        <div class="ds-pick">
          <VmSlot state={typeState} class="ds-pick-type min-w-0" fn="synthType">
            <ChoicePicker
              options={DRUM_SYNTH_TYPE_NAMES}
              selected={type ? typeIndex : undefined}
              onSelect={(index) => write('synthType', index)}
              label="Drum Synth type"
              caption="Type"
              tint={color.primary}
              ghost={typeState === 'none'}
            />
          </VmSlot>
          <!-- The type's models, one button each: a `use:press`, since this
               row is worked with a pad held under another finger. -->
          <VmSlot state={stateOf('synthModel')} class="ds-pick-model min-w-0" fn="synthModel">
            <div class="device-segmented seg-grid ds-models" role="group" aria-label="Model" style="--btn-tint: {color.primary};">
              {#each type?.models ?? [] as option, index (option.name)}
                <button
                  type="button"
                  class="device-segment ds-option"
                  class:active={modelIndex === index}
                  aria-pressed={modelIndex === index}
                  aria-label={option.name}
                  use:press={{ onPress: () => write('synthModel', index), touchAction: 'none' }}
                >
                  {option.short}
                </button>
              {/each}
            </div>
          </VmSlot>
        </div>
        <div class="ds-voice">
          {#if model && model.knobs.length === 0 && !model.mode}
            <div class="ds-hint ds-hint-inline">
              <div class="ds-hint-detail">{model.name} has no controls of its own</div>
            </div>
          {/if}
          {#each model?.knobs ?? [] as knob, index (knob.param)}
            {@const fn = VOICES[index]}
            <VmSlot state={stateOf(fn)} class="flex-1 flex flex-col min-w-0" {fn} badgeAt="edge">
              <DeviceSlider
                value={t(fn, 0)}
                labelOrientation="horizontal"
                title={knob.label}
                face="knob"
                knobSize="m"
                knobFit
                {color}
                isGhost={stateOf(fn) === 'none'}
                onInteraction={(value) => write(fn, value)}
              />
            </VmSlot>
          {/each}
          {#if model?.mode}
            {@const mode = model.mode}
            <VmSlot state={stateOf('voiceMode')} class="flex-1 flex flex-col min-w-0" fn="voiceMode">
              <div class="ds-mode">
                <div class="ds-mode-name">{mode.label}</div>
                <div class="device-segmented ds-mode-options" role="group" aria-label={mode.label} style="--btn-tint: {color.primary};">
                  {#each mode.options as option, index (option)}
                    <button
                      type="button"
                      class="device-segment ds-option"
                      class:active={modeIndex === index}
                      aria-pressed={modeIndex === index}
                      use:press={{ onPress: () => write('voiceMode', index), touchAction: 'none' }}
                    >
                      {option}
                    </button>
                  {/each}
                </div>
              </div>
            </VmSlot>
          {/if}
        </div>
      </div>
    {/if}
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

  /* ---- Model: the choosers on one line, the model's controls under it. */
  .ds-model {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    gap: var(--central-gap);
    min-width: 0;
    min-height: 0;
  }
  .ds-pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: var(--central-gap);
    min-width: 0;
    --picker-h: var(--height-touch, 44px);
  }
  .ds-models {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    height: var(--height-touch, 44px);
  }
  .ds-option {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    min-width: 0;
    min-height: 0;
    font-size: 0.8125rem;
    line-height: 1.1;
    overflow: hidden;
    white-space: nowrap;
  }
  .ds-voice {
    display: flex;
    gap: var(--central-gap);
    min-width: 0;
    min-height: 0;
  }
  .ds-mode {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    gap: 0.25rem;
    height: 100%;
    min-height: 0;
  }
  .ds-mode-name {
    font-size: 0.75rem;
    font-weight: var(--font-weight-medium);
    text-align: center;
    color: var(--label);
  }
  .ds-mode-options {
    display: flex;
    flex-direction: column;
    flex: 0 1 auto;
    min-height: 0;
  }
  .ds-mode-options > .ds-option {
    flex: 1 1 0;
    min-height: 1.75rem;
  }

  /* ---- The card that stands where a pad's sound will: a flat well, the
     way the pitch-only kit names its class. */
  .ds-hint {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-well);
    color: var(--foreground);
    font-family: var(--font-sans);
    text-align: center;
    padding: 0.5rem;
    min-width: 0;
    min-height: 0;
  }
  .ds-hint-inline {
    flex: 1 1 0;
    border-color: transparent;
    background: none;
  }
  .ds-hint-title {
    font-size: 1.125rem;
    font-weight: var(--font-weight-medium);
    letter-spacing: 0.02em;
    line-height: 1.1;
  }
  .ds-hint-detail {
    font-size: 0.8125rem;
    font-weight: var(--font-weight-medium);
    color: var(--signal-dim);
  }

  /* Ink (ADR-544): an option's word is a label, the chosen one ON's block;
     the card is a slab with no drawn edge. */
  :global([data-grammar="flat"]) .ds-option {
    font-weight: var(--font-weight-medium);
    color: var(--label);
  }
  :global([data-grammar="flat"]) .ds-option.active {
    background: var(--on-bg);
    color: var(--on-fg);
  }
  :global([data-grammar="flat"]) .ds-hint {
    border-color: transparent;
    color: var(--label);
  }
  :global([data-grammar="flat"]) .ds-hint-detail {
    color: var(--value);
  }
</style>
