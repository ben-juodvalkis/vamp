# FX Device Controls

When adding new FX device controls, refer to the comprehensive guide:

📖 **[Adding Device Guide](../../../../../../documentation/adding-device-guide.md)**

## Key Points for Device Controls:

### Tap-to-Load Support
All controls use the modular `handleTap` from BaseDeviceControl:

```svelte
<BaseDeviceControl slotKey="echo" {device} title="Echo">
  {#snippet children({ sendParam, storePendingParam, triggerLoad, handleTap, openView, isGhost, isLoading, color })}
    <DeviceXY
      onTap={handleTap}  <!-- Simple: just pass the function -->
      onInteraction={(x, y) => {
        openView();      // the view follows the gesture; a no-op once it is up
        // parameter control logic
      }}
    />
  {/snippet}
</BaseDeviceControl>
```

`handleTap` automatically:
- **Opens the device's central view** through `openView()` — the
  top-level device view, or the Drum Rack view's pane while a pad is
  scoped (issue #491; see "The pad scope" below). Never call
  `centralDisplayStore.setView('device', …)` from a tile yourself.
- **Appoints the device** in Live (the blue hand) when the slot has one —
  and so does every drag frame, through `openView()`, so a controller
  following the hand follows the iPad. `fxChainStore.appoint` sends only
  when the surface's last report (`/looping/v3/device/appointed`) puts
  the hand elsewhere; a tap always sends. Not under a track hold.
- **Never loads.** A ghost tile loads on its **first drag frame**
  (`triggerLoad`, called from `onInteraction`), not on a tap — ADR-167.
  This line used to say the opposite; a tile whose tap should load is a
  design change, not a forgotten call.

A tile whose type has no registered view passes
`disableCentralViewOnTap`: the router resolves an unknown type to the
placeholder view.

### One definition per device control (ADR-479)

**A device's control lives in `deviceControls.ts` and nowhere else**: its
kind (XY, slider, the EQ's tone pad), the parameters it reads and writes,
the math, its rest values and how a preset file reads onto it. `ControlTile`
draws any entry as a live tile (`BaseDeviceControl` + `browser/FaceControl`),
and it is what the tiles (most tile files are one-line wrappers), the
chain overview's cells and the central views' mounts are; the browser's
preset tiles draw the same entry at the file's values. A tile that draws
something of its own (Reverb's portrait, Utility's meter) takes its
parameters and math from its entry. Never write a parameter index, a range
or a conversion in a component. The procedure is the `add-looping-device`
skill.

**A control may name a picture** (`picture`, `browser/devicePictures.ts`,
2026-10-26): a sketch of what the device does drawn behind it from the
values it shows — Echo's rings, a compressor's transfer curve, Redux's
stepped sine, Saturator's glowing tube, the Arpeggiator's run. Drawn on the chain
overview's cells and the browser's tiles (they provide `PICTURE_CONTEXT`),
never in a central view; a control's
`icon` (the Gtr, Bass and Wah racks' marks) follows the same rule.

### The FX section is the effect rows; the chain is the phone's (ADR-563, ADR-569)

**On the iPad the FX section is `EffectRows`**: two rows of effects in fixed
places (`effectRowsLayout.ts`), under the chain strip (`ChainStrip`,
`chainStrip.ts`, ADR-576): a chip per device on the chain, a tap opening its
view, a drag moving it. The strip's empty space is the + that opens the
palette's four rows of chips over the rows until one is picked
(`ChainPalette`'s `corner` mode with `cornerLeft`). `ChainOverview`, described below, is the
phone's Track tab.

### The chain overview (ADR-485)

**The FX grid is gone (2026-10-26, the user's call).** The FX section is
`ChainOverview` alone: the selected track's chain (or a scoped pad's), one
cell per device, each drawing its tile, across the whole width; above it the palette bar (ADR-523), a fixed set of
effect chips in family blocks, each a plain tile under its family's bar with its icon in the family's colour (ADR-557), the same on every track
(`services/effectPalette`, `chain/PaletteChip`), one grid with no gaps,
closed by a downward chevron (ADR-548), with Utility, Shifter and
Limiter under it as ordinary chips (each family one column, four deep,
Ben's layout of 2026-11-23). The section is six equal rows, a row of chips
each: at rest the bar is its first two rows and the chain the other four,
or, once the chain wraps to two rows, the bar one row and the chain five
(the phone keeps one row). The chevron
opens the bar to four rows (lit) at finger-down: a tap latches it open
and a second tap closes it, a hold past `momentaryHoldMs` closes it on
release (Solo's rule), and a slide from it onto a chip loads that chip, while sliding back
to let go on the chevron closes the bar and loads nothing (the chevron
is a press on the bar's own gesture); a finger on a
chip opens it for as long as it is down (a 120ms hold, or at once on a
slide), letting go on a chip loads it, and a quick tap loads without
opening. Open, held or latched, the bar lies over the chain, which never
moves, dimmed. A latched bar (its chevron pointing up) stays open until the
chevron or a touch outside it closes it: on the chain that touch presses
nothing, anywhere else it does its own job too (ADR-549). The bar has no way to the browser (the phone keeps a fixed bar,
44px or 186px). A tap on a cell's header bar is Device On (no power button);
a drag from it reorders.
`FXGrid.svelte`, the grid/chain switch (`FxPanelSwitch`), the ten-column
placement (`col` / `row` / `span`, `cellFor`, the `*_CELL`s) and the Drum
cell's Chorus rule (`drumCell.svelte.ts`) went with it.

What stays: `fxGridLayout.ts` is the **slot table** (a position per device
type and the tile it is drawn with), which tiles, chain cells and central
views resolve their device through (`getFxGridSlot`, `useFxGridSlot`). A
position is a name, not a place. The tiles (`*Control.svelte`) are the chain
cells' faces. **Every device type has its own central view**, registered
under its `DEVICE_PRESETS` key, because a chain cell opens its device by
that key: a view draws its own device and no other. A view for a device the
track does not hold is reached only by loading one (a Recent button, the
browser); its controls are ghosts until then.

**Gtr and Bass draw the ordinary coloured fill (user, 2026-09-15).** Gain
cannot: its cell IS the track's meter (`track` on the `DeviceSlider`), so
its line shows the fader. Bass rests at 0 rather than the 1.0 the preset
stores: a cold slot at the ceiling painted the whole cell solid, which reads
as a lit state. The rest value is only the cold read.

### Racks unfold, as in Live's device view (ADR-529)

An Audio Effect, Instrument or MIDI Effect Rack's cell has a fold chevron
at the left of its header bar
(down folded, right open, toward its chains). The fold is Live's own Show Devices toggle (the
rack's `show_devices` row, held for every rack drawn), so it mirrors Live
both ways. Open, the rack is followed by its chain list (`chain/ChainListFace`,
one cell, when it has two or more chains) and the chosen chain's devices,
each an ordinary cell, all standing on the rack's arm at their foot (the Group Track
panhandle, one per open rack and none per chain; a tap on it folds the
rack). A tap on a row chooses the chain shown
(`rackFold.chainOf` / `selectChain`: Live's selected chain, the rack's
`selected_chain` row, so it mirrors Live both ways), a tap on its
lamp is the chain's on/off, and a drag up or down on the row is its volume.
The chosen chain has no + (ADR-551): a top-level cell dragged over a
device inside it lights that cell with a bar on the side it will go, and
let go it moves into the chain before or after that device
(`device/move_into`); over the chain list it goes to the chosen chain's
end. The cell hides where it was let go until Live shows it in the chain,
then flies from there into place while the other cells slide.
An open rack holds its `chain_devices` row (`services/rackChains.svelte`),
which brings the chains and the devices' records
(`selectedTrackStore.chainDevices`); a device inside a rack is a real device
everywhere, and a tap makes it its type's pick, so its view controls it
(`fxGridStore.getSlot` admits a picked rack-chain device). A face must not
overflow its cell: a short nested cell's glyph once covered its own header
and swallowed the chevron's taps, so the header sits above the face and
`.cell-face` clips.

### A rack's macros, as Live's panel (ADR-530, ADR-532)

A rack's cell (`chain/RackFace`) and the Audio Effect and Instrument Rack
views (`central/RackMacroPanel`) lay out its macros by one rule,
`liveMacroSlots` (`utils/macroLayoutUtils`): Live's macro panel, two rows
numbered row by row, half the rack's visible macros a row (the
`visible_macro_count` row, eight until it answers), a macro still named
"Macro N" dim in its place. The cell shows the panel's left columns, both
rows (compact knobs in a short cell), and "+N" counts the named macros left
out (`rackMacroWindow`). A Pattern Rack keeps its mark; in both rack
views macros whose names pair them are one XY pad ("X Cutoff" then "Y Reso",
"Attack" then "Release", or "XY …" twice: `padsFromMacros`, ADR-591); the
chain cell keeps their knobs.
Both rack views carry the rack's variations down the left
(`central/RackVariations`, ADR-531): a tap recalls, a hold deletes (no Store or
Rand); names from the rack's preset file (`/api/rack-variations`).
A rack with a macro mapped to its chain selector draws named buttons in that
macro's place (`central/RackChooser`, ADR-589), found from the same file
(`/api/rack-chooser`), and only its other named macros as knobs.
A macro that is a switch (Live 13's button macros; the surface's
`macro_switches` row, ADR-590) is a button in its knob's place, there and on
the rack's face in the chain (`MacroSwitch`).

### Parameter reads (post-ADR-359)

**Read with `paramValueArmed`, not `paramValue`. No component-local `$state` shadows.**

```svelte
let cutoffValue = $derived(
  device
    ? selectedTrackStore.paramValueArmed(selectedTrackStore.paramPath(device, 1)) ?? 1
    : 1
);
```

The armed-aware reader returns the UI's last-written value during a drag's round-trip and the v3 store value otherwise. Pre-load FX-grid gestures land in the store via `fxGridStore`'s new-device hook before any reactive consumer can observe the device-arrival, so the read above is consistent across pre-load → post-load handoff.

**Don't write `param1Value = x` inside `onInteraction`.** With `$derived` reads the assignment is invalid; the `sendParam` (or `selectedTrackStore.setParamValue`) call below it already arms+writes the store. The `$derived` re-runs and the visual updates.

**Lossy controls (Echo time, Pitch step) snap to the actual quantized value** during drag. ADR-140's component-local-state trick that hid this is gone — the new behavior matches what Live actually applied. The arm prevents the visual from jumping on the surface's confirmation echo; the snap happens because subsequent finger frames send new (unquantized) inputs that the surface keeps quantizing.
### The pad scope (issue #491, 2026-09-10)

While a pad is held or latched on the selected track's Drum Rack, **the
chain is that pad's**. `ChainOverview` provides the `fxScope` context
(`central/fxScope.ts`, a getter — the scoped pad can move under a
mounted tile) from `activeDrumRackScope()`, subscribes the rack's
`vm.padFx` presence row so the flip is instant at touch-down, subscribes
the scoped pad's own `vm.padChain.<note>` row for exactly as long as it
is scoped (the surface answers with the pad's D/P bundle and keeps its
values live; refcounted with the Drum Rack view, which holds the same
row for its pane — keyed on the rack path and note, never on the scope
object, which a census re-emit rebuilds), draws a frame in the pad's
ink (an `outline` drawn INSIDE the box — the FX section scrolls, so
anything outside it is clipped) and a **scope chip** naming the pad,
absolutely placed so it takes no cell from the tiles (a pad Live left
uncoloured would otherwise leave the grid looking unchanged while
meaning something else). A tile's amounts are the selected track's ink
(ADR-544): a device family has no colour of its own, except in the effect
rows (ADR-563), where `TileInk` draws each place in its palette family's ink.

**Every tile's `device` prop is resolved against the scope too**
(`getFxGridSlot(position, scopeKey)`, 2026-09-11): a tile derives the
values it draws from that prop, and the first cut resolved it against
the track only — so under a held pad the XY showed the track's device
(or the defaults) while `BaseDeviceControl` wrote to the pad's, and
every release snapped the dot home; Live had the right value the whole
time. Reads and writes must resolve the same record.
`BaseDeviceControl` reads the scope: its slot is
`getFxGridSlot(key, padPath)`, `triggerLoad` loads INTO the pad,
`storePendingParam` queues in the pad's slot table, and **`openView()`**
— a new snippet parameter every control now calls instead of
`centralDisplayStore.setView('device', …)` — goes through
`services/deviceViewRouter.svelte.ts`, which sets the Drum Rack view's
pane under a scope and swaps the top-level view otherwise. A preset
without `padScoped: true` wears `.device-unscoped` under a scope:
ghost-dimmed, inert — since 2026-09-11 that is Permute alone; every
grid tile may live on a pad. The amp racks and plug-in presets load
through the browser and are moved into the chain, a MIDI effect goes in
after the MIDI effects already at the chain's head, directly before
the pad's instrument (which the surface finds by type, never by
position), a native device by name. Through the browser fallback a MIDI
effect transits the track at index 0, so the rack's path shifts for
~200 ms: the scope drops for that window (its latch is keyed on the
rack path, which returns) and the pad's records come from the
re-subscription's cold read rather than the composite — measured
2026-09-11; the by-name path has no such window.
A pad with a load in flight keeps its chain row subscribed after the
finger lifts (the store's `watchLoadingPads`, 2026-09-11): the load completes
against the pad's map, which only refreshes while the row is held, so a
lift inside the surface's 150 ms composite window used to leave the slot
`loading` until the timeout.
A track change clears every scope, so the grid is always the track's on
arrival (2026-09-11).
`data-fx-scope` on the tile root carries the pad note for tests and
shot recipes.
