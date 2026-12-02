<script lang="ts">
  /**
   * RoarCentralView — Roar's view (slot `roar`, ADR-515).
   *
   * The band is one face (ADR-513): Input's Drive and Tone frequency, the
   * first stage (its shaper and filter types as tabs, the filter a pad),
   * the feedback as a pad, and Global's Comp, Output and Dry/Wet. Full
   * screen (ADR-511) is the board: every stage, the routing, the feedback,
   * the four modulation sources, as Live's expanded Roar shows them
   * (`roar/RoarPages.svelte`). Tone and Stage 1's shaper Amount are the
   * chain cell's XY, so the face leaves them out.
   *
   * Parameters bind by Live's name (`usePanelParams`); the routing mode is
   * the device property `routing_mode_index`. A ghost draws the face's
   * controls dimmed, and the first touch loads Roar.
   *
   * One ink (ADR-544): every amount is the selected track's, as the slot's
   * scheme hands it over; a section's name is a label, a pick's value a
   * value, a lit switch on's block. The band's knobs are one size.
   */
  import { useFxGridSlot } from '$lib/components/v6/central/useFxGridSlot.svelte';
  import { centralDisplayStore } from '$lib/stores/v6/centralDisplayStore.svelte';
  import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
  import InstrumentBoard from '../InstrumentBoard.svelte';
  import RoarPages, { ROAR_BOARD } from './roar/RoarPages.svelte';
  import { usePanelParams } from './panel/usePanelParams.svelte';
  import { ROAR_ROUTING_PROPERTY } from '../../device-panel/roarParams';

  const fx = useFxGridSlot('roar');
  const params = usePanelParams(() => fx.device ?? undefined);

  let devicePath = $derived(fx.devicePath);
  let routing = $derived(
    devicePath ? (selectedTrackStore.propertyValue(devicePath, ROAR_ROUTING_PROPERTY) as number | undefined) : undefined
  );

  $effect(() => {
    if (!devicePath) return;
    return selectedTrackStore.subscribeProperty(devicePath, ROAR_ROUTING_PROPERTY);
  });

  function setRouting(index: number) {
    if (devicePath) selectedTrackStore.setPropertyValue(devicePath, ROAR_ROUTING_PROPERTY, index);
  }
</script>

<!-- NO {#if device} gate: a ghost draws the face, and a touch loads it. -->
<div
  class="roar-root h-full w-full overflow-hidden relative"
  class:slot-ghost={fx.isGhost}
  data-device="roar"
  onpointerdowncapture={() => fx.loadIfGhost()}
>
  {#if fx.device && centralDisplayStore.expanded}
    <InstrumentBoard rows={ROAR_BOARD} ink={fx.color.primary}>
      {#snippet tile(id)}
        <RoarPages page={id} {params} ink={fx.color} {routing} {setRouting} />
      {/snippet}
    </InstrumentBoard>
  {:else}
    <!-- At full screen with no Roar loaded there is no board to draw: the
         face keeps the band's height at the top, not stretched over the
         screen with its knobs adrift in it. -->
    <div class="roar-face" class:at-band-height={centralDisplayStore.expanded}>
      <RoarPages page="face" {params} ink={fx.color} {routing} {setRouting} />
    </div>
  {/if}
</div>

<style>
  .roar-face {
    width: 100%;
    height: 100%;
    min-height: 0;
  }
  /* The band's body at the default sections, 1366 x 1024. */
  .roar-face.at-band-height {
    height: min(100%, 18.125rem);
  }
</style>
