<script lang="ts">
  /**
   * A rack's chooser (ADR-589): one named button per chain the rack picks
   * between (a sampled instrument's articulations), the one playing ON's
   * block. A pick-one set, so one segmented tab; its grid takes the shape
   * that keeps the buttons widest for the names in the room there is.
   */
  import { press } from '$lib/actions/press';
  import { selectedTrackStore, type DeviceRecord } from '$lib/stores/v6/selectedTrackStore.svelte';
  import { patternGridShape } from '$lib/utils/macroLayoutUtils';
  import { choiceAt, type RackChooser } from '$lib/utils/rackChooser';

  interface Props {
    rack: DeviceRecord;
    chooser: RackChooser;
  }

  let { rack, chooser }: Props = $props();

  /** A button's width over its height: a name reads across. */
  const ASPECT = 2;

  let width = $state(0);
  let height = $state(0);
  const shape = $derived(patternGridShape(chooser.choices.length, width, height, ASPECT));
  const path = $derived(selectedTrackStore.paramPath(rack, chooser.paramIndex));
  const active = $derived(choiceAt(chooser, selectedTrackStore.paramValueArmed(path)));
</script>

<div class="rack-chooser" role="group" aria-label={chooser.title} data-debug="rack-chooser">
  <span class="caption">{chooser.title}</span>
  <div class="room" bind:clientWidth={width} bind:clientHeight={height}>
    <div
      class="choices device-segmented seg-grid"
      style="grid-template-columns: repeat({shape.cols}, minmax(0, 1fr)); grid-template-rows: repeat({shape.rows}, minmax(0, 1fr));"
    >
      {#each chooser.choices as choice, i (i)}
        <button
          type="button"
          class="choice device-segment"
          class:active={i === active}
          aria-pressed={i === active}
          use:press={{ onPress: () => selectedTrackStore.setParamValue(path, choice.value) }}
        >{choice.label}</button>
      {/each}
    </div>
  </div>
</div>

<style>
  .rack-chooser {
    flex: 3 1 0;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
  }
  /* The house eyebrow, as the variations' column names itself. */
  .caption {
    font-size: 0.8125rem;
    font-weight: var(--font-weight-medium);
    line-height: 1rem;
    color: var(--value);
    text-align: center;
  }
  .room {
    flex: 1 1 0;
    min-height: 0;
    position: relative;
  }
  .choices {
    position: absolute;
    inset: 0;
    display: grid;
  }
  .choice {
    min-width: 0;
    min-height: 0;
    padding: 0 0.5rem;
    font-size: 1rem;
    font-weight: var(--font-weight-medium);
    line-height: 1.15;
    text-align: center;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
</style>
