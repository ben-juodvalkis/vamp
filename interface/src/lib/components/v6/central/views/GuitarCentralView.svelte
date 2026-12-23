<script lang="ts">
  import { press } from '$lib/actions/press';
  /**
   * The Guitar/Bass rack's view (`GuitarBass.adg`, the `guitar` slot).
   *
   * Two amps in one rack (ADR-581), and the Amp pair at the left picks the one
   * that plays (macro 9). Every section keeps its place and size whichever
   * plays (ADR-583): Gain, which drives both, and Tone (Bass, Mid, Treble,
   * centred on 63.5) at the right never change. Between them the guitar has
   * its Spring (X) / Room (Y) and Tremolo (rate X, amount Y) pads, and the
   * bass its Mix across the same width. Macros are 0..127 on the wire. On
   * the face grid (ADR-510).
   *
   * An older set's Guitar rack has the guitar alone, so it draws no Amp pair.
   *
   * NO {#if device} gate - always renders, handles its own state.
   */

  import DeviceXY from '$lib/components/v6/device-panel/DeviceXY.svelte';
  import { useFxGridSlot } from '$lib/components/v6/central/useFxGridSlot.svelte';
  import FaceGrid from '../FaceGrid.svelte';
  import FaceSection from '../FaceSection.svelte';
  import FaceSeam from '../FaceSeam.svelte';
  import PanelEyebrow from './panel/PanelEyebrow.svelte';
  import ParamColumn from './fx/ParamColumn.svelte';
  import { AMP_TONE, AMP_TONE_REST, GUITAR_BASS, isBassChain } from '$lib/components/v6/device-panel/deviceControls';

  const guitar = useFxGridSlot('guitar');

  // The selected track's ink, as the slot's scheme hands it over (ADR-544).
  let guitarInk = $derived(guitar.color);

  const GTR = { spring: 2, tremRate: 3, tremAmount: 4, room: 5 } as const;
  const MACRO_MAX = 127;
  const gtrValue = (macro: number) => (guitar.paramValue(macro) ?? 0) / MACRO_MAX;
  const sendGtr = (macro: number, normalized: number) => guitar.sendParam(macro, normalized * MACRO_MAX);

  const hasBass = $derived(guitar.device?.name !== 'Guitar');
  const bass = $derived(hasBass && isBassChain(guitar.paramValue(GUITAR_BASS.chain)));
  const AMPS = [
    { title: 'Guitar', bass: false, chain: 0 },
    { title: 'Bass', bass: true, chain: MACRO_MAX }
  ];

  const GAIN = [{ index: GUITAR_BASS.gain, title: 'Gain', rest: 0, max: MACRO_MAX }];
  const BASS_MIX = [{ index: GUITAR_BASS.bassMix, title: 'Bass Mix', rest: MACRO_MAX, max: MACRO_MAX }];

  // The amp's tone stack, three knobs centred on the rack's 63.5 (user, 2026-12-10).
  const TONE = [
    { index: AMP_TONE.guitar.bass, title: 'Bass', rest: AMP_TONE_REST, max: MACRO_MAX, center: AMP_TONE_REST },
    { index: AMP_TONE.guitar.mid, title: 'Mid', rest: AMP_TONE_REST, max: MACRO_MAX, center: AMP_TONE_REST },
    { index: AMP_TONE.guitar.treble, title: 'Treble', rest: AMP_TONE_REST, max: MACRO_MAX, center: AMP_TONE_REST }
  ];
</script>

<div class="guitar-layout" data-view="guitar">
  <FaceGrid sections={hasBass ? [1, 1, 2, 2, 1] : [1, 2, 2, 1]}>
    {#if hasBass}
      <FaceSection span={1}>
        <div class="amps device-segmented" class:slot-ghost={guitar.isGhost} role="radiogroup" aria-label="Amp">
          {#each AMPS as amp (amp.title)}
            <button
              class="device-segment"
              class:active={bass === amp.bass}
              role="radio"
              aria-checked={bass === amp.bass}
              use:press={{ onPress: () => guitar.sendParam(GUITAR_BASS.chain, amp.chain) }}
            >{amp.title}</button>
          {/each}
        </div>
      </FaceSection>
      <FaceSeam ink={guitarInk.primary} />
    {/if}
    <FaceSection span={1}>
      <ParamColumn fx={guitar} ink={guitarInk} boxes={GAIN} />
    </FaceSection>
    <FaceSeam ink={guitarInk.primary} />

    {#if bass}
      <!-- Both pads' columns and the seam between them, so nothing moves. -->
      <FaceSection span={4} style="grid-column: span 5;">
        <div class="bass-mix face-span-all">
          <ParamColumn fx={guitar} ink={guitarInk} boxes={BASS_MIX} />
        </div>
      </FaceSection>
    {:else}
      <FaceSection span={2}>
        {#snippet head()}<PanelEyebrow title="Reverb" color={guitarInk.primary} />{/snippet}
        <div class="guitar-xy face-span-all" class:slot-ghost={guitar.isGhost}>
          <DeviceXY
            xValue={gtrValue(GTR.spring)}
            yValue={gtrValue(GTR.room)}
            title="Spring/Room"
            icon="reverb"
            isGhost={guitar.isGhost}
            showCurve={false}
            color={guitarInk}
            onTap={() => guitar.loadIfGhost()}
            onInteraction={(x, y) => {
              sendGtr(GTR.spring, x);
              sendGtr(GTR.room, y);
            }}
          />
        </div>
      </FaceSection>
      <FaceSeam ink={guitarInk.primary} />

      <FaceSection span={2}>
        {#snippet head()}<PanelEyebrow title="Tremolo" color={guitarInk.primary} />{/snippet}
        <div class="guitar-xy face-span-all" class:slot-ghost={guitar.isGhost}>
          <DeviceXY
            xValue={gtrValue(GTR.tremRate)}
            yValue={gtrValue(GTR.tremAmount)}
            title="Tremolo"
            icon="tremolo"
            isGhost={guitar.isGhost}
            showCurve={false}
            color={guitarInk}
            onTap={() => guitar.loadIfGhost()}
            onInteraction={(x, y) => {
              sendGtr(GTR.tremRate, x);
              sendGtr(GTR.tremAmount, y);
            }}
          />
        </div>
      </FaceSection>
    {/if}
    <FaceSeam ink={guitarInk.primary} />

    <FaceSection span={1}>
      {#snippet head()}<PanelEyebrow title="Tone" color={guitarInk.primary} />{/snippet}
      <ParamColumn fx={guitar} ink={guitarInk} boxes={TONE} face="knob" knobSize="m" />
    </FaceSection>
  </FaceGrid>
</div>

<style>
  .guitar-layout {
    height: 100%;
    width: 100%;
  }

  /* Two amps stacked, half the column each. */
  .amps {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    min-height: 0;
  }

  .amps > .device-segment {
    flex: 1 1 0;
    min-height: 0;
    font-size: 1rem;
  }

  .bass-mix,
  .guitar-xy {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .bass-mix > :global(*),
  .guitar-xy > :global(*) {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
  }
</style>
