<script lang="ts">
  /**
   * A rack macro that is a switch (ADR-590), drawn in its knob's place: the
   * name, and in the rack's own view (`size="l"`) Live's word for how it
   * stands. A tap writes the macro's other end, as Live's button does.
   */
  import { press } from '$lib/actions/press';
  import { macroSwitchState } from '$lib/utils/macroSwitches';

  interface Props {
    name: string;
    labels: readonly [string, string];
    /** The macro's value, 0..127. */
    value: number;
    size?: 's' | 'l';
    onChange: (value: number) => void;
  }

  let { name, labels, value, size = 'l', onChange }: Props = $props();
  const at = $derived(macroSwitchState(labels, value));
</script>

<button
  type="button"
  class="physical-button btn-toggle macro-switch size-{size}"
  class:active={at.on}
  aria-pressed={at.on}
  use:press={{ onPress: () => onChange(at.next) }}
>
  <span class="name">{name}</span>
  {#if size === 'l'}<span class="state">{at.label}</span>{/if}
</button>

<style>
  .macro-switch {
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    padding: 0.5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    overflow: hidden;
    line-height: 1.15;
    text-align: center;
    font-size: 1rem;
    font-weight: var(--font-weight-medium);
  }
  .name {
    max-width: 100%;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .state {
    font-size: 0.8125rem;
    opacity: 0.75;
  }
  /* In a chain cell, about its knob's height however tall the cell is. */
  .size-s {
    max-height: 5rem;
    align-self: center;
    padding: 6px 2px 2px;
    font-size: 0.6875rem;
  }
</style>
