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
   * Macros whose names pair them ("X Cutoff" then "Y Reso", "Attack" then
   * "Release") are one XY pad (ADR-591), full height and first, which moves
   * the rest off Live's places too: its other named macros, as with a
   * chooser. A switch or the chooser's macro is never half of a pad.
   *
   * A macro that is a switch, as Live 13's button macros are, is a button in
   * its place (ADR-590).
   */
  import { selectedTrackStore, type DeviceRecord } from '$lib/stores/v6/selectedTrackStore.svelte';
  import DeviceSlider from '../device-panel/DeviceSlider.svelte';
  import DeviceXY from '../device-panel/DeviceXY.svelte';
  import MacroSwitch from '../device-panel/MacroSwitch.svelte';
  import { MACRO_SWITCHES, parseMacroSwitches } from '$lib/utils/macroSwitches';
  import { glyphForName } from '$lib/config/controlGlyphMap';
  import { buildMacroLayout, liveMacroSlots, padsFromMacros } from '$lib/utils/macroLayoutUtils';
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

  const layout = $derived.by(() => {
    const visible = selectedTrackStore.propertyValue(rack.devicePath, VISIBLE_MACROS);
    const names = selectedTrackStore.paramNamesForDevice(rack);
    const named = buildMacroLayout(names, 1, typeof visible === 'number' ? visible : 16)
      .filter((m) => !chooser?.isMacro || m.macroIndex !== chooser.paramIndex);
    const pads = padsFromMacros(named.filter((m) => !switches.has(m.macroIndex)));
    if (chooser || pads.length > 0) {
      const inPad = new Set(pads.flatMap((p) => [p.x.macroIndex, p.y.macroIndex]));
      const rest = named.filter((m) => !inPad.has(m.macroIndex)).map((m) => ({ ...m, dim: false }));
      const rows = rest.length > 1 ? 2 : 1;
      return { pads, rows, cols: Math.ceil(rest.length / rows), slots: rest };
    }
    return { pads, ...liveMacroSlots(names, typeof visible === 'number' ? visible : undefined) };
  });
  /** Columns across the panel, a pad two of them. */
  const across = $derived(layout.pads.length * 2 + layout.cols);

  const valueOf = (index: number) =>
    (selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(rack, index)) ?? 0) / MACRO_MAX;
  const setValue = (index: number, v: number) =>
    selectedTrackStore.setParamValue(selectedTrackStore.paramPath(rack, index), v * MACRO_MAX);
  const readoutOf = (index: number) => selectedTrackStore.paramDisplay(selectedTrackStore.paramPath(rack, index));
</script>

<div class="rack-panel">
{#if chooser}<RackChooser {rack} {chooser} />{/if}
{#each layout.pads as pad (pad.x.macroIndex)}
  <div class="macro-pad" data-pad-macros="{pad.x.macroIndex},{pad.y.macroIndex}">
    <DeviceXY
      xValue={valueOf(pad.x.macroIndex)}
      yValue={valueOf(pad.y.macroIndex)}
      title={pad.title}
      titleAt="bottom"
      color={ink}
      rateLabel={[readoutOf(pad.x.macroIndex), readoutOf(pad.y.macroIndex)].filter(Boolean).join(' · ') || undefined}
      rateWhileDragging
      onInteraction={(x, y) => {
        setValue(pad.x.macroIndex, x);
        setValue(pad.y.macroIndex, y);
      }}
    />
  </div>
{/each}
{#if layout.slots.length > 0}
<div
  class="rack-macro-panel"
  style:flex-grow={chooser ? Math.min(layout.cols, 4) : layout.pads.length > 0 ? layout.cols : 1}
  data-macro-rows={layout.rows}
  data-macro-cols={layout.cols}
  style:grid-template-columns="repeat({layout.cols}, minmax(0, 1fr))"
  style:grid-template-rows="repeat({layout.rows}, minmax(0, 1fr))"
>
  {#each layout.slots as m, k (k)}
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
          knobCaptionBelow={chooser !== null || across > 4}
          icon={glyphForName(m.name)}
          color={ink}
          readout={readoutOf(m.macroIndex)}
          onInteraction={(v) => setValue(m.macroIndex, v)}
        />
      {/if}
    </div>
  {/each}
</div>
{/if}
</div>

<style>
  /* The chooser's buttons, the pads, then the knobs, side by side. */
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
  /* A pad stands in for two macros: two columns, the panel's height. */
  .macro-pad {
    flex: 2 1 0;
    min-width: 0;
    min-height: 0;
    display: flex;
  }
  .macro-pad > :global(*) {
    flex: 1 1 0;
    min-width: 0;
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
