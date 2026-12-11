<script lang="ts">
  import type { DeviceRecord } from '$lib/stores/v6/selectedTrackStore.svelte';
  import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
  import { session } from '$lib/stores/session.svelte';
  import { trackHoldScope } from '$lib/stores/v6/trackHoldScope.svelte';
  import { readFxScope } from '$lib/components/v6/central/fxScope';
  import { landingEffects } from '$lib/stores/v6/landingEffects.svelte';
  import { readLanding } from './landingScope';
  import BaseDeviceControl from './BaseDeviceControl.svelte';
  import DeviceXY from './DeviceXY.svelte';
  import ReverbPortrait from '../central/views/reverb/ReverbPortrait.svelte';
  import ReverbIrDisplay from '../central/views/reverb/ReverbIrDisplay.svelte';
  import { reverbTail, decayAtTailX } from '../central/views/reverb/reverbTail';
  import { useReverbIrPicture } from '../central/views/reverb/useReverbIrPicture.svelte';
  import { HYBRID, LIVE_DEFAULTS, ROUTING_CONVOLUTION, algorithmFor } from './hybridReverbParams';
  import { controlFor, resolveParam, type ParamRef, type XyControl } from './deviceControls';
  import { getContext } from 'svelte';
  import DevicePicture from '../browser/DevicePicture.svelte';
  import { PICTURE_CONTEXT } from '../browser/devicePictures';

  interface Props {
    device: DeviceRecord | null;
    position: import('$lib/config/fxGridLayout').PositionKey;
  }

  let { device, position }: Props = $props();

  let devicePath = $derived((device as any)?.devicePath);

  // The `reverb` control (`deviceControls`): Decay across, Dry/Wet up. The
  // portrait below places the same Decay on the tail's time axis.
  const REVERB = controlFor('reverb') as XyControl;
  // Before a Reverb lands (a ghost's first drag, a chain cell still
  // loading), the values written to it while it loads.
  const getFxScope = readFxScope();
  const scopeKey = $derived(getFxScope()?.padPath ?? trackHoldScope.scopeKey());
  // A chain cell's Reverb on its way into Live reads its own load's (ADR-540).
  const getLanding = readLanding();
  const landing = $derived(getLanding());
  const pending = $derived(
    landing ? landingEffects.get(landing)?.pending : device ? undefined : selectedTrackStore.getFxGridSlot(position, scopeKey).pendingParams
  );
  const get = (ref: ParamRef) =>
    device && !landing ? selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, resolveParam(ref))) : pending?.get(resolveParam(ref));

  // Reactive view of armed/store state.
  let at = $derived(REVERB.read(get));
  let decayTimeValue = $derived(at.x);
  let dryWetValue = $derived(at.y);

  /** A parameter's raw value, or Live's default before the device answers. */
  function raw(index: number): number {
    return (device ? selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, index)) : undefined) ?? LIVE_DEFAULTS[index] ?? 0;
  }

  // What the reverb sounds like, drawn behind the pad once there is one
  // (ADR-477; the Reverb view's own pictures until then): an algorithm's
  // tail, whose X is where the tail ends, so the handle rides its decay mark;
  // an IR's waveform, under the pad's own axes. An empty slot keeps the
  // plain pad.
  let runsIr = $derived(!!device && raw(HYBRID.routing) === ROUTING_CONVOLUTION);
  let tail = $derived(device && !runsIr ? reverbTail(raw, session.tempo) : null);
  const irPicture = useReverbIrPicture(() => devicePath, () => runsIr);
  // Where tiles draw pictures (the chain's cells, the effect rows), a
  // Reverb with no portrait yet (a ghost, one loading) draws the control's
  // own tail picture behind its pad, as every other ghost does.
  const pictured = getContext<boolean>(PICTURE_CONTEXT) === true;

  /**
   * The pad names what the reverb is (user, 2026-11-06): the algorithm, or
   * the IR's file (its extension dropped), not the device's name, which the
   * cell's header already says. "Reverb" while there is nothing to name.
   */
  let padTitle = $derived.by(() => {
    if (!device) return 'Reverb';
    if (runsIr) return irPicture.file ? irPicture.file.replace(/\.[a-z0-9]+$/i, '') : 'IR';
    return algorithmFor(raw(HYBRID.algoType)).name;
  });

  // Convert 0-1 slider value to IR size factor range (0.2 to 5, with 1.0 at halfway)
  function mapToIRSizeFactor(sliderValue: number): number {
    // Clamp input to 0-1 range
    const clamped = Math.max(0, Math.min(1, sliderValue));
    
    if (clamped <= 0.5) {
      // Map 0-0.5 slider to 0.2-1.0 IR size factor
      return 0.2 + (clamped * 2) * (1.0 - 0.2);
    } else {
      // Map 0.5-1.0 slider to 1.0-5.0 IR size factor  
      return 1.0 + ((clamped - 0.5) * 2) * (5.0 - 1.0);
    }
  }
</script>

<BaseDeviceControl {position} {device} title="Reverb">
  {#snippet children({ sendParam, storePendingParam, triggerLoad, handleTap, isGhost, isLoading, color, openView })}
    <div class="reverb-cell">
    {#if tail && !isGhost && !isLoading}
      {@const onset = tail.input.onset}
      <ReverbPortrait
        input={tail.input}
        crossoverLabel={tail.crossoverLabel}
        compact
        title={padTitle}
        {color}
        onTap={handleTap}
        onMove={(x, y) => {
          openView();
          for (const [ref, value] of REVERB.write(decayAtTailX(x, onset), y, get)) sendParam(resolveParam(ref), value);
        }}
        onRelease={(x) => {
          if (devicePath) {
            selectedTrackStore.setPropertyValue(devicePath, 'ir_size_factor', mapToIRSizeFactor(decayAtTailX(x, onset)));
          }
        }}
      />
    {:else}
    {#snippet tailBackground()}
      <DevicePicture kind={REVERB.picture!} x={decayTimeValue} y={dryWetValue} ink={color.primary} />
    {/snippet}
    {#snippet irBackground()}
      <ReverbIrDisplay
        wave={irPicture.wave}
        status={irPicture.status}
        category={irPicture.category}
        attack={irPicture.attack}
        decay={irPicture.decay}
        size={irPicture.size}
        shaping={irPicture.shaping}
        {color}
        compact
      />
    {/snippet}
    <DeviceXY
      xValue={decayTimeValue}
      yValue={dryWetValue}
      title={padTitle}
      isGhost={isGhost || isLoading}
      {color}
      background={runsIr && !isGhost && !isLoading ? irBackground : pictured ? tailBackground : undefined}
      onTap={handleTap}
      onInteraction={(x, y) => {
        // Update central display immediately on interaction
        openView();

        if (isGhost || isLoading) {
          // Trigger load on first ghost interaction
          if (isGhost) {
            triggerLoad();
          }
          // Store as pending - will be applied when device loads
          for (const [ref, value] of REVERB.write(x, y, get)) storePendingParam(resolveParam(ref), value);
        } else {
          // Device is active - send immediately during drag (cache updates optimistically)
          for (const [ref, value] of REVERB.write(x, y, get)) sendParam(resolveParam(ref), value);
        }
      }}
      onRelease={(x, y) => {
        if (devicePath && !isGhost && !isLoading) {
          const irSizeFactorValue = mapToIRSizeFactor(x);
          selectedTrackStore.setPropertyValue(devicePath, 'ir_size_factor', irSizeFactorValue);
        }
      }}
    />
    {/if}
    </div>
  {/snippet}
</BaseDeviceControl>

<style>
  .reverb-cell {
    display: contents;
  }
  /* The pad's name (the algorithm or IR) is not drawn for now: a plate
     behind it read as a black box over the picture, and plain text was lost
     in the tail (user, 2026-11-06). It still names the pad for VoiceOver. */
  .reverb-cell :global(.center-title) {
    display: none;
  }
</style>
