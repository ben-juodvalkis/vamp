<script lang="ts">
  import { press } from '$lib/actions/press';
  /**
   * The Guitar/Bass rack's view (`GuitarBass.adg`, the `guitar` slot).
   *
   * Two amps in one rack (ADR-581), and the Amp pair at the left picks the one
   * that plays (macro 9). The guitar's face is Gain, a Spring (X) / Room (Y)
   * pad, a Tremolo pad (rate X, amount Y) and Tone; the bass's is its Mix
   * and Tone, the only macros that reach it. The big slider is the tile
   * itself with its tap disabled (this is its home), which drives whichever
   * amp is playing. Tone is Bass, Mid and Treble, centred on 63.5, shared by
   * both. Macros are 0..127 on the wire. On the face grid (ADR-510).
   *
   * An older set's Guitar rack has the guitar alone, so it draws no Amp pair.
   *
   * NO {#if device} gate - always renders, handles its own state.
   */

  import GuitarControl from '$lib/components/v6/device-panel/GuitarControl.svelte';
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

  // The amp's tone stack, three knobs centred on the rack's 63.5 (user, 2026-12-10).
  const TONE = [
    { index: AMP_TONE.guitar.bass, title: 'Bass', rest: AMP_TONE_REST, max: MACRO_MAX, center: AMP_TONE_REST },
    { index: AMP_TONE.guitar.mid, title: 'Mid', rest: AMP_TONE_REST, max: MACRO_MAX, center: AMP_TONE_REST },
    { index: AMP_TONE.guitar.treble, title: 'Treble', rest: AMP_TONE_REST, max: MACRO_MAX, center: AMP_TONE_REST }
  ];
</script>

<div class="guitar-layout" data-view="guitar">
  <FaceGrid sections={[...(hasBass ? [1] : []), ...(bass ? [1, 3] : [1, 2, 2, 3])]}>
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
      {#snippet head()}<PanelEyebrow title={bass ? 'Mix' : 'Gain'} color={guitarInk.primary} />{/snippet}
      <div class="gain" class:slot-ghost={guitar.isGhost}>
        <GuitarControl device={guitar.device} disableCentralViewOnTap={true} icon="guitar" />
      </div>
    </FaceSection>
    <FaceSeam ink={guitarInk.primary} />

    {#if !bass}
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
      <FaceSeam ink={guitarInk.primary} />
    {/if}

    <FaceSection span={3}>
      {#snippet head()}<PanelEyebrow title="Tone" color={guitarInk.primary} />{/snippet}
      <ParamColumn fx={guitar} ink={guitarInk} boxes={TONE} face="knob" knobSize="l" span={3} />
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

  .gain,
  .guitar-xy {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .gain > :global(*),
  .guitar-xy > :global(*) {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
  }
</style>
