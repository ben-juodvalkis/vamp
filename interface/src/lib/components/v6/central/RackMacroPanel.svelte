<script lang="ts">
  /**
   * A rack's macros in its central view, laid out as Live's macro panel
   * (ADR-532): two rows numbered row by row, as many columns as half its
   * visible macros, each a knob where Live has it, one still named
   * "Macro N" drawn dim, as Live greys it. The same rule as the chain cell
   * (`liveMacroSlots`), so the two and Live agree.
   *
   * Every knob is the selected track's ink (ADR-544): a macro had a colour
   * of its own from a wheel of eight, which said nothing about the macro.
   * The knobs are one size, the largest their equal cells hold: up to four
   * columns a cell is wide, so a knob is large with its name beside it;
   * past four the name goes under it, where a cell is too narrow to hold
   * "Pre-Delay" beside a knob.
   *
   * A rack with a chooser (ADR-589) has its macro's place in the panel taken
   * by the chooser's buttons, so the panel is no longer Live's: the buttons,
   * then its other named macros.
   *
   * A macro that is a switch, as Live 13's button macros are, is a button in
   * its place (ADR-590).
   */
  import { selectedTrackStore, type DeviceRecord } from '$lib/stores/v6/selectedTrackStore.svelte';
  import DeviceSlider from '../device-panel/DeviceSlider.svelte';
  import MacroSwitch from '../device-panel/MacroSwitch.svelte';
  import { MACRO_SWITCHES, parseMacroSwitches } from '$lib/utils/macroSwitches';
  import { glyphForName } from '$lib/config/controlGlyphMap';
  import { buildMacroLayout, liveMacroSlots } from '$lib/utils/macroLayoutUtils';
  import type { DeviceColorScheme } from '$lib/config/devicePresets';
  import { useRackChooser } from '$lib/services/rackChooser.svelte';
  import RackChooser from './RackChooser.svelte';
  import { selectedAmountScheme } from '$lib/utils/selectedTrackInk';

  interface Props {
    rack: DeviceRecord;
    /**
     * Not read: a macro has no colour of its own (ADR-544). Kept so
     * `AudioEffectRackCentralView`, which still passes it, compiles; drop
     * it there and here together.
     */
    colorAt?: (place: number) => DeviceColorScheme;
  }

  let { rack }: Props = $props();
  const ink = $derived(selectedAmountScheme());


  const MACRO_MAX = 127;
  const VISIBLE_MACROS = 'visible_macro_count';

  $effect(() => selectedTrackStore.subscribeProperty(rack.devicePath, VISIBLE_MACROS));
  $effect(() => selectedTrackStore.subscribeProperty(rack.devicePath, MACRO_SWITCHES));
  const switches = $derived(parseMacroSwitches(selectedTrackStore.propertyValue(rack.devicePath, MACRO_SWITCHES)));

  const chooserOf = useRackChooser(() => rack);
  const chooser = $derived(chooserOf.current);

  const grid = $derived.by(() => {
    const visible = selectedTrackStore.propertyValue(rack.devicePath, VISIBLE_MACROS);
    const names = selectedTrackStore.paramNamesForDevice(rack);
    if (chooser) {
      const rest = buildMacroLayout(names, 1, typeof visible === 'number' ? visible : 16)
        .filter((m) => !chooser.isMacro || m.macroIndex !== chooser.paramIndex)
        .map((m) => ({ ...m, dim: false }));
      const rows = rest.length > 1 ? 2 : 1;
      return { rows, cols: Math.ceil(rest.length / rows), slots: rest };
    }
    return liveMacroSlots(names, typeof visible === 'number' ? visible : undefined);
  });

  const valueOf = (index: number) =>
    (selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(rack, index)) ?? 0) / MACRO_MAX;
</script>

<div class="rack-panel">
{#if chooser}<RackChooser {rack} {chooser} />{/if}
{#if grid.slots.length > 0}
<div
  class="rack-macro-panel"
  style:flex-grow={chooser ? Math.min(grid.cols, 4) : 1}
  data-macro-rows={grid.rows}
  data-macro-cols={grid.cols}
  style:grid-template-columns="repeat({grid.cols}, minmax(0, 1fr))"
  style:grid-template-rows="repeat({grid.rows}, minmax(0, 1fr))"
>
  {#each grid.slots as m, k (k)}
    {@const labels = m && switches.get(m.macroIndex)}
    <div class="macro-slot" class:dim={m?.dim} data-macro-index={m?.macroIndex}>
      {#if m && labels}
        <MacroSwitch
          name={m.name}
          {labels}
          value={valueOf(m.macroIndex) * MACRO_MAX}
          onChange={(v) => selectedTrackStore.setParamValue(selectedTrackStore.paramPath(rack, m.macroIndex), v)}
        />
      {:else if m}
        <DeviceSlider
          value={valueOf(m.macroIndex)}
          title={m.name}
          face="knob"
          knobSize="l"
          knobCaptionBelow={chooser !== null || grid.cols > 4}
          icon={glyphForName(m.name)}
          color={ink}
          readout={selectedTrackStore.paramDisplay(selectedTrackStore.paramPath(rack, m.macroIndex))}
          onInteraction={(v) => selectedTrackStore.setParamValue(selectedTrackStore.paramPath(rack, m.macroIndex), v * MACRO_MAX)}
        />
      {/if}
    </div>
  {/each}
</div>
{/if}
</div>

<style>
  /* The chooser's buttons, then the knobs, side by side. */
  .rack-panel {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    display: flex;
    gap: var(--central-gap);
  }
  .rack-macro-panel {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    display: grid;
    gap: var(--central-gap);
  }
  .macro-slot {
    display: flex;
    min-width: 0;
    min-height: 0;
  }
  .macro-slot.dim {
    opacity: 0.35;
  }
  .macro-slot > :global(*) {
    flex: 1 1 0;
    min-width: 0;
  }
</style>
