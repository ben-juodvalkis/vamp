<script lang="ts">
  /**
   * Instrument Rack Central View
   *
   * The rack's variations down the left when it stores any (ADR-531), then
   * the swap pill across the top (2026-09-16) over its macros: one knob per
   * macro as Live's macro panel lays them out (ADR-532, `RackMacroPanel`),
   * or, for a rack that names macros "XY …", a pad for each pair beside
   * the rest. The wheels that stood under the pill left for the MidiWheels
   * device's chain cell (user, 2026-10-26).
   *
   * Every amount is the selected track's ink (ADR-544). A macro took a
   * colour of its own from an eight-hue wheel (`getControlColor`) until
   * then; the wheel answers with the track's ink now, so the per-macro
   * plumbing is gone.
   */
  import RackVariations from '../RackVariations.svelte';
  import RackMacroPanel from '../RackMacroPanel.svelte';
  import RackChooser from '../RackChooser.svelte';
  import { useRackChooser } from '$lib/services/rackChooser.svelte';
  import { selectedTrackStore } from '$lib/stores/v6/selectedTrackStore.svelte';
  import DeviceSlider from '../../device-panel/DeviceSlider.svelte';
  import DeviceXY from '../../device-panel/DeviceXY.svelte';
  import { glyphForName } from '$lib/config/controlGlyphMap';
  import HostedSwapPill from '../HostedSwapPill.svelte';
  import type { InstrumentInfo } from '$lib/services/instrumentService';
  import { selectedAmountScheme } from '$lib/utils/selectedTrackInk';
  import DeviceEmptyState from '../DeviceEmptyState.svelte';
  import { buildMacroLayout, pairXYPrefixedMacros } from '$lib/utils/macroLayoutUtils';

  // Import constants
  import constants from '$config/constants.json';

  interface Props {
    instrument?: InstrumentInfo | null;
  }

  let { instrument }: Props = $props();

  // Track reactive state

  // PR-4a-6a5: path-keyed device lookup (v3 tree, chain-order indexed).
  // Returns `undefined` on cold start — same "show ghost" posture as
  // the v2 .find() it replaces.
  let device = $derived(selectedTrackStore.instrumentDevice(instrument));

  // Device configuration constants (use audioEffectRack config - same macro structure)
  const MACRO_COUNT = constants.devices.audioEffectRack?.macroCount ?? 16;
  const MACRO_MAX = constants.devices.audioEffectRack?.macroRange?.max ?? 127;

  // One ink (ADR-544): the selected track's, for every macro and the empty state.
  let rackInk = $derived(selectedAmountScheme());

  // Parameter state - single array for all macros
  let macroValues = $state(Array(MACRO_COUNT).fill(0));

  // PR-3.5.4: derived from the v3 store; preset swaps re-run automatically.
  let parameterNames = $derived(
    device ? selectedTrackStore.paramNamesForDevice(device) : []
  );

  const controlLayout = $derived(buildMacroLayout(parameterNames, 1, MACRO_COUNT));
  // Macros whose first word is "XY" pair up into pads (the rack's own
  // convention, named in Live): "XY Cutoff" + "XY Res" → a Cutoff/Res pad.
  const pairs = $derived(pairXYPrefixedMacros(controlLayout));
  // The chooser takes its macro's place here too (ADR-589); a rack with no
  // pair has its own in `RackMacroPanel`.
  const hasXyPair = $derived(pairs.some((item) => item.kind === 'xy'));
  const chooserOf = useRackChooser(() => (hasXyPair ? device : undefined));
  const chooser = $derived(chooserOf.current);
  const layoutItems = $derived(
    pairs.filter((item) => !(chooser?.isMacro && item.kind === 'slider' && item.control.macroIndex === chooser.paramIndex))
  );
  // Knobs want near-square cells (ADR-509): two rows filled column by
  // column, neighbours paired top over bottom, past two macros; a pad is
  // two columns wide, every row.
  const macroColumns = $derived(layoutItems.reduce((n, item) => n + (item.kind === 'xy' ? 2 : 1), 0));
  const macroRows = $derived(macroColumns > 2 ? 2 : 1);
  // A rack with no XY pair draws its macros as Live's panel lays them out
  // (ADR-532); one that pairs macros into pads keeps the paired layout.

  // Update all macro values in single effect
  $effect(() => {
    if (device) {
      // Read all macro parameter values (1-MACRO_COUNT) from cache
      macroValues = Array.from({ length: MACRO_COUNT }, (_, i) =>
        selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, i + 1)) ?? 0
      );
    } else {
      // No device - reset all values
      macroValues = Array(MACRO_COUNT).fill(0);
    }
  });

  // Parameter change handler for sliders (normalized 0-1 input, converts to 0-127)
  function handleSliderChange(paramIndex: number, normalizedValue: number) {
    if (device) {
      selectedTrackStore.setParamValue(selectedTrackStore.paramPath(device, paramIndex), normalizedValue * MACRO_MAX);
    }
  }

  // Get normalized value (0-1) for a macro index
  function getNormalizedValue(macroIndex: number): number {
    return macroValues[macroIndex - 1] / MACRO_MAX;
  }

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

        <!-- One knob per named macro (ADR-509), as Live draws a rack's
             macros: two rows filled column by column, neighbours paired top
             over bottom. An XY pad stands in for two macros: two columns,
             every row. -->
        {#if device && controlLayout.length > 0 && !hasXyPair}
          <RackMacroPanel rack={device} />
        {:else if controlLayout.length > 0}
          <div class="macro-row">
          {#if device && chooser}<RackChooser rack={device} {chooser} />{/if}
          <div class="macro-grid" style:--macro-rows={macroRows}>
          {#each layoutItems as item}
            {#if item.kind === 'xy'}
              <div class="control-slot xy-slot" style:grid-row="span {macroRows}">
                <DeviceXY
                  xValue={getNormalizedValue(item.x.macroIndex)}
                  yValue={getNormalizedValue(item.y.macroIndex)}
                  title={item.title}
                  color={rackInk}
                  onInteraction={(x, y) => {
                    handleSliderChange(item.x.macroIndex, x);
                    handleSliderChange(item.y.macroIndex, y);
                  }}
                />
              </div>
            {:else}
              <div class="control-slot">
                <DeviceSlider
                  value={getNormalizedValue(item.control.macroIndex)}
                  title={item.control.name}
                  face="knob"
                  knobSize="l"
                  icon={glyphForName(item.control.name)}
                  color={rackInk}
                  readout={device ? selectedTrackStore.paramDisplay(selectedTrackStore.paramPath(device, item.control.macroIndex)) : undefined}
                  onInteraction={(val) => handleSliderChange(item.control.macroIndex, val)}
                />
              </div>
            {/if}
          {/each}
          </div>
          </div>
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

  .control-slot {
    display: flex;
    min-height: 0;
    min-width: 0;
    height: 100%;
    flex-shrink: 1;
  }

  /* The chooser's buttons, when the rack has one, then the macros. */
  .macro-row {
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    gap: var(--central-gap);
  }

  /* One row or two (filled column by column), every column one share. */
  .macro-grid {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    display: grid;
    grid-template-rows: repeat(var(--macro-rows, 2), minmax(0, 1fr));
    grid-auto-flow: column dense;
    grid-auto-columns: minmax(0, 1fr);
    gap: var(--central-gap);
  }

  /* An XY pad stands in for two macros: two columns, every row. */
  .xy-slot {
    grid-column: span 2;
  }

  /* The pill's column: wide enough for the pill to name the preset
     between its two 44px halves (at 10rem it read "Auro…"). */
  .pill-group {
    flex: 0 0 auto;
    min-width: 0;
  }

</style>
