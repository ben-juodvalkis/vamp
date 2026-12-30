<script lang="ts">
  /**
   * Instrument Rack Central View
   *
   * The rack's variations down the left when it stores any (ADR-531), then
   * the swap pill across the top (2026-09-16) over its macros
   * (`RackMacroPanel`: Live's panel, ADR-532, or pads for the macros its
   * names pair, ADR-591). The wheels that stood under the pill left for the MidiWheels
   * device's chain cell (user, 2026-10-26).
   *
   * Every amount is the selected track's ink (ADR-544). A macro took a
   * colour of its own from an eight-hue wheel (`getControlColor`) until
   * then; the wheel answers with the track's ink now, so the per-macro
   * plumbing is gone.
   */
  import RackVariations from '../RackVariations.svelte';
  import RackMacroPanel from '../RackMacroPanel.svelte';
  import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
  import HostedSwapPill from '../HostedSwapPill.svelte';
  import type { InstrumentInfo } from '$lib/services/instrumentService';
  import { selectedAmountScheme } from '$lib/utils/selectedTrackInk';
  import DeviceEmptyState from '../DeviceEmptyState.svelte';
  import { buildMacroLayout } from '$lib/utils/macroLayoutUtils';

  // Import constants
  import constants from '$config/constants.json';

  interface Props {
    instrument?: InstrumentInfo | null;
  }

  let { instrument }: Props = $props();

  // PR-4a-6a5: path-keyed device lookup (v3 tree, chain-order indexed).
  // Returns `undefined` on cold start — same "show ghost" posture as
  // the v2 .find() it replaces.
  let device = $derived(selectedTrackStore.instrumentDevice(instrument));

  // Device configuration constants (use audioEffectRack config - same macro structure)
  const MACRO_COUNT = constants.devices.audioEffectRack?.macroCount ?? 16;

  // One ink (ADR-544): the selected track's, for every macro and the empty state.
  let rackInk = $derived(selectedAmountScheme());

  // PR-3.5.4: derived from the v3 store; preset swaps re-run automatically.
  let parameterNames = $derived(
    device ? selectedTrackStore.paramNamesForDevice(device) : []
  );

  const controlLayout = $derived(buildMacroLayout(parameterNames, 1, MACRO_COUNT));
</script>

<div class="h-full w-full flex flex-col" data-density="compact">
  {#if instrument}
    <div class="flex-1 min-h-0 flex gap-(--central-gap) p-(--central-inset)">
      <!-- Its macro variations down the left (ADR-531). -->
      {#if device}<RackVariations rack={device} />{/if}
      <div class="controls-panel">
        <!-- The swap pill lies across the top, over the macros. It led the
             row over the wheels (user's layout, 2026-09-16) until they left
             for the MidiWheels device's chain cell (user, 2026-10-26).
             Drawn whatever the rack's macros are, so it stays put while a
             rack loads or names none. -->
        <div class="pill-group">
          <HostedSwapPill />
        </div>

        <!-- Its macros, a pad for each pair their names make (ADR-532, ADR-591). -->
        {#if device && controlLayout.length > 0}
          <RackMacroPanel rack={device} />
        {:else}
          <!-- No used macros yet (loading or none configured) -->
          <div class="flex-1 flex items-center justify-center text-muted-foreground">
            <p class="text-sm">Loading macros...</p>
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <!-- Default state when no Instrument Rack present -->
    <DeviceEmptyState message="Load an Instrument Rack to access controls" color={rackInk.primary} />
  {/if}
</div>

<style>
  .controls-panel {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--central-gap);
    min-height: 0;
    overflow: hidden;
  }

  /* The pill's column: wide enough for the pill to name the preset
     between its two 44px halves (at 10rem it read "Auro…"). */
  .pill-group {
    flex: 0 0 auto;
    min-width: 0;
  }

</style>
