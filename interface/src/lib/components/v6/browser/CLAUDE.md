# Drill-Down Browser

Full-screen, one-layer-per-tap instrument/preset browser (ADR-391). Replaced the
old Miller-column `UnifiedGestureBrowser` + its gesture stack (deleted 2026-07-03).
Touch-first (iPad Safari).

## Interaction model

- **The sidebar** (`SidebarRail.svelte`, ADR-579): Record, then the
  player's own buttons in the player's order. **Recent** is a button at the left
  of the open browser's bar (ADR-584); a second tap goes back to the folder. A button is a folder
  or an audio track (`types/sidebar.ts`); the list is the Mac's
  (`sidebarStore`, `/api/sidebar`), and every button is known by its `id`.
  Playing, one press covers the whole sidebar (`slideOut.svelte.ts`, ADR-585;
  not on the phone): touching a button makes its track, the finger can slide on
  to another button, a folder button's folders come out beside it, and what it
  lifts on loads: a folder's own patch (`folderPatches`, else the first preset in it), or the button's. A
  touch that ends on no sound takes its track back (`placeDefault.takeBack`,
  `audioPart.takeBack` → `discardTrack`). Where the sidebar is too long for the
  screen and scrolls, everything waits for the release. While open, the Record slot swaps to a
  red **X** that closes and the **Lock** beside it, two equal fields level with
  the top bar's controls.
- **The buttons are set up in Settings → Sidebar** (ADR-580,
  `../settings/SidebarSection.svelte`), not here. "Choose a patch…" there is
  this browser with `browserModeStore.pickingFor` on: a tap on a tile saves it
  to that button instead of loading, nothing loads or prepares, the other
  buttons do nothing, and the tap or the X goes back to Settings
  (`sidebarSetup.back`).
- **A tap on a folder button loads its patch and opens at the top of the
  button's folder** (ADR-577, 585), however far inside it the patch is. `tapRailCategory` asks `placeDefault.tap({ id, vendorId })`
  (`placeDefault.ts`: onto the *selected* track while it has no clip, else a new
  one; null when the button has no patch or the track already holds a pick made
  through it), then `openOnPatch`, which prepares no track of its own
  (`prep: false`): an auto-target prepare could land on some other empty track.
  `tapLoadsDefault()` says when a tap may load at all.
- **A take starting on the selected track closes the browser** unless it is
  locked (the `take` effect): from the queued slot, not the bar line.
- **Hold an instrument or kit tile to make it what the open button loads**
  (`defaultPress`); the star marks it. Those tiles are on `use:press`; the
  other tiles keep their `onclick`.
- **An audio button** (ADR-578, ADR-586): `services/audioPart.svelte.ts` makes the
  audio track at the touch (`touch`), then names and routes it and loads its
  effect for what the finger lifts on (`play`): the button, or one of the
  `choices` it slides out.
- **Opening a Place resumes its button's last location; tapping the Place that's
  already open on screen restarts at its top** (`topOf`: the folder the button
  opens in, ADR-579, else the Place's root; the player can still go up above it).
  The reset gesture is unchanged
  (it's how you get back to the top from deep inside — and tapping the open Place
  at its root still closes); what's new is that every *other* tap resumes instead
  of re-walking the tree — from a closed browser, from the scale picker, or from
  a different Place, whose tree isn't on screen to be reset. `restore` is just
  `!isSameOpen`. Memory is per rail *button* and per half of the switch
  (`rememberedPathKey(buttonId, isAudioSource)` in `browserNavigationStore`): a
  Place keeps one vendorId whichever half it shows, and a preset path means
  nothing among its samples. Simpler and Audio share one memory (same samples,
  same folders). Written
  by `rememberCurrentPath()` on every navigation — `enterFolder`, `goToCrumb`,
  and the root-reset arm of `selectCategory` (backing out to the root *is* your
  new location) — so it survives both the X and the post-load auto-close.
  Session-lived, not persisted: it tracks where you were during a set. The
  root-reset arm can therefore only ever clear the memory of the Place you were
  looking at. `selectCategory(vendor, {restore})` carries the split;
  a restored non-root path preps its landing-pad track exactly as `enterFolder`
  would (ADR-397 — otherwise a resumed browser is the one place you can stand on
  a preset grid with no fresh track waiting), and `loadCurrentLevel` verifies the
  first restored level: a level with no folders *and* no presets means the
  catalog moved under the memory, so it's forgotten and the browser falls back to
  the root.
- **One top-bar switch: `[Instrument | Simpler | Clip | Effect]` (ADR-397, revises
  ADR-395/396; kept for the Places, Ben 2026-09-24: "could the header be the same
  as it used to be?"; relabeled from MIDI | Simpler | Audio 2026-09-25 — play it,
  or let it play; Effect added 2026-10-25, ADR-478. The mode ids are
  `midi | simpler | audio | effects`).** With a Place open, the top bar carries a single segmented
  switch (`browserModeStore.browseMode`, a projection over `sourceMode` ×
  `audioLoadTarget`, plus `browseEffects` — see the stores note): **Instrument**
  (`midi`) → the Place's instruments and kits (→ MIDI track); **Effect**
  (`effects`) → its audio and MIDI effect presets, a pick added to the selected
  track's chain or the scoped pad's (no track prep); **Simpler** → its samples and audio clips, a pick lands
  on a fresh Simpler (→ MIDI track); **Clip** (`audio`) → the same plus its MIDI
  clips, a pick lands as a clip (an `.alc` makes its own track — a MIDI clip's is
  still silent, plan §5 follow-ups). The switch takes the bar's right half (2026-09-14, user's call: "they
  should be able to take up like half of the width"); the Lock sits beside the
  close X in the rail's top slot (2026-10-20). The switch is a **kind filter**
  (`PlacesAdapter.setKindFilter`, set on every level load; the groups are
  `$lib/utils/placeKinds`'s, via `groupsForMode`): Instrument shows instruments
  and kits, Simpler samples and clips, Clip those and `midi-clips`, Effect a
  Place's audio and MIDI effect presets (2026-10-25, ADR-478), and a folder is kept or dropped from its `kinds` counts
  without descending. `setBrowseMode` drives it: presets↔samples restarts at the
  Place's root (`selectCategory`); Simpler↔Clip keeps the same samples + place and
  only re-preps for the new track kind. Among samples a Place's root holds only
  its `Samples` folder, which the level loader opens directly (`openLoneFolder`),
  so Simpler and Clip land among the samples in one tap. The mode **persists
  across opens** (ADR-397) — a fresh open resumes the last Instrument/Simpler/Clip
  choice (`sourceMode` / `audioLoadTarget` in `localStorage`), it does *not* reset
  to Instrument; a pending clip-replace still forces Clip. Switching Places keeps the
  current mode so you can sweep samples across Places — unless the next Place has
  nothing for that segment: one with **no samples** greys Simpler
  (`simplerUnavailableForCurrent`) and Clip unless it has MIDI clips
  (`clipUnavailableForCurrent`), one with **no presets** greys Instrument
  (`midiUnavailableForCurrent`), both from the index's per-kind counts before any
  catalog is read, and opening such a Place flips the switch to a segment it can fill
  (never mid-replace — `tapRailCategory` refuses a Place with nothing of the
  replace's half). The switch shows for Places only (not Recent/Scale).
- **Track prep fires when the mode is committed — first drill *or* switch tap
  (ADR-397).** `selectCategory` marks ready without prepping (bare type-select
  shouldn't spawn a track); `preprepForCurrentMode` then runs from `enterFolder`
  (each drill from a Place's root) and from `setBrowseMode` (every switch tap),
  creating the landing-pad track so the pick reuses it (Python create-or-reuse) —
  restoring the "a fresh track appears" feedback. **Prep is liberal on purpose:**
  redundant calls are cheap because `_decide` reuses an existing empty track and
  only creates a fresh one once the prepped track has been dirtied — so a
  locked-open browser gets a new track for each new instrument, no dedup flag
  needed. **MIDI + Simpler** prep a MIDI track and reuse cleanly; **Audio**
  deliberately does *not* pre-prep (Live's Browser always makes its own track for an
  `.alc` clip — `TrackPrepareComponent._handle_alc_prepare` — so a pre-prepped empty
  audio track would strand an auto-armed track). Audio keeps prepping at load time.
  Folder-less Place roots and Recent fall back to load-time prep.
- **Replace modes force their source + hide the browse switch.** Both are opened
  from a **tap on the swap pill's name** (ADR-442 — it moved there from
  ClipCentralView's column-9 Replace Inst / Replace clip buttons, and is a tap
  rather than that column's 800ms hold) and pin the swap to an existing
  track, so the switch is replaced by a status pill (flipping to a sample source
  would ignore the pin and spawn a new track):
  - *Replace-audio-clip* (`openAudioBrowserForReplace`, audio clips) forces
    **Audio**, shows a **"Replace clip"** pill, and the next pick routes through
    `replaceAudioClip` (clip-into-slot, no track prep). Opened by the clip
    pill's square (`useClipSwap.open`), pinned to the **focused** clip's slot —
    the same clip the pill itself steps. Switching to MIDI cancels
    the pending replace. Raw samples work; `.alc`-into-an-existing-slot is a known
    limitation (ADR-395).
  - *Replace-instrument* (`openForReplace`, MIDI clips) — opened by the
    instrument pill's square (`useInstrumentSwap.open`), pinned to the selected
    track — forces **MIDI** (ADR-397 —
    it must, now the mode persists across opens), shows a **"Replace inst"** pill,
    and the pick loads via `prepareForPreset(replaceTrackPath)` — swap in place, no
    new track. `preprepForCurrentMode` skips its landing-pad prep in both replace
    modes.
  - **It opens ON the track's own patch, not where you were last (ADR-441).**
    The hold freezes the track's recorded patch (`TrackRecord.preset`) beside
    the pin and `openForReplace` carries both; `revealReplaceTarget` then asks
    `presetSiblings` — the swap pill's own lookup — for the catalog leaf holding
    it — through the Places alias map, so a patch recorded before the Places
    lands on its copy — and lands there, that tile wearing the `.loaded`
    outline.
    `selectCategory(vendor, {at})` is the third arm beside `restore` and the
    root reset: land HERE and remember it as this button's location. The path
    needs no `pendingRestoreKey` verification — it came out of the same catalog
    file the adapter is about to read the level from.
    **The lookup is not awaited**: a cold `/api/places/<id>.json` is multi-MB, so
    the browser expands where it was and re-skins when the folder resolves
    (`revealToken` guards a slow read against a newer open, and a mode dropped
    meanwhile — a different track selected — cancels it). Keyed on replace mode
    *arming*, not on the browser expanding, so a **locked** browser that is
    already persistent gets the same landing.
    When nothing resolves (no record, a path no Place holds) the open still
    **re-skins a pane that was among samples back to the Place's presets**:
    `openForReplace` flips the switch to MIDI, and the level-load effect then
    reloads the same (samples) path with the preset filter — an empty screen
    under the "Replace inst" pill. A Place keeps one vendorId in both halves,
    so the pane itself records which half it was loaded in (`paneAmongSamples`,
    set when a level commits and read when the replace arms, before the flip's
    reload lands). The rule told a sample pane by its vendorId (`audio-clips`)
    before the Places, which a Place never changes, so from the Phase 4 switch
    until the cutover it never fired. That whole three-way decision is
    `replaceLanding` in `drillDownModel` — pure and table-tested, because both
    of its wrong answers are decisions, not plumbing.
  - **The replace-instrument pin's lifetime is the browser's, and the lock
    decides how long that is.** Unlocked it is one-shot — `handlePostLoad`
    closes the browser and the close drops the pin. Locked, the browser stays
    open and so does the pin, *deliberately*: that is the audition-in-place
    mode, where pick after pick swaps the instrument on the same track. Nothing
    in the load path special-cases replace.
    **`handleClose()` is what clears the pin, so every close must go through
    it** (an earlier auto-close set `isExpanded = false` directly, leaving the
    pin armed behind a browser that looked shut, so the next open kept swapping
    onto the old track). Replace-audio-clip clears its own target inside
    `tryReplaceAudioClip`.
    **Since the close is now optimistic it happens BEFORE the load's awaits**,
    so `commitPresetLoad` captures the pin's value — and every other
    browser-state read — up front. That ordering is load-bearing: read the pin
    after `handlePostLoad()` and you get `null`, and the swap silently becomes
    a new track.
  - **Selecting a different track cancels an armed replace-instrument** (the
    `selectedTrackStore.selectedTrackPath` effect). The pin is a path frozen at
    arm time, not a live read, so once the performer moves on it means nothing —
    and a *locked* browser would otherwise keep swapping onto the track they
    left. Cancelling reverts the status pill to the browse switch, so the mode
    change is visible. A replace load resolves to the pinned track and echoes
    that selection, which matches the pin and leaves the mode armed.
  - `commitPresetLoad` is the shared load tail behind **both** the card tap
    (`loadPreset`) and the folder long-press random pick (`loadRandomFromFolder`),
    so the pin applies identically. The random pick used to inline its own copy
    that never passed `replaceTrackPath` — while armed, it silently ignored
    replace mode and prepped a separate track.
- **One layer per screen.** Folder tiles → deeper folders → preset tiles; a
  leaf shows presets (`screenKind`). A level holding subfolders AND presets of
  its own is `mixed` (2026-09-28, Ben's call): its folders first, then its
  presets under one header ("Presets" / "Samples", hold for a random pick), on
  one preset-density ruler in one windowed scroller — the grouped screen's
  machinery with the folders as a headerless first section. Until then those
  presets were hidden (FX › Nature › Animals › Birds hid 218 samples).
- **Depth-cap-flattened presets are re-grouped by origin folder (ADR-403).** The
  generator's `capFolderDepth` (`scripts/catalogShape.ts`) collapses folders past `catalog.maxFolderDepth`
  into one flat list but each preset keeps its physical `path`; the browser
  recovers the lost subfolder per preset at render time (`groupPresetsByOrigin`)
  and renders headed sections — calm sticky header (folder name + count +
  hairline), loose bucket (presets directly in the folder) first with no header.
  Tile geometry inside sections comes from `computeGroupedGridLayout`, which
  shares `computeGridLayout`'s scoring so grouped tiles are **identical** to
  plain-grid tiles once the content scrolls. A leaf with nothing to recover
  (single bucket) renders the plain grid, unchanged. `currentPath` is matched
  inside `preset.path` as an ordered non-contiguous subsequence anchored from the
  right — elided single-child wrappers (generator `collapseSingleChains`) and
  name collisions can't mis-bucket a preset; unmatchable paths fail soft into
  the loose bucket.
- **Small sections pack side-by-side into row-bands (ADR-409).** A screen full of
  1–2-tile sections used to strand each on its own full-width row (dead space).
  `packGroupedSections(groups, cols)` bins the sections into bands before render:
  a **big** section (tile count > `cols`, i.e. more than one row) gets its own
  full-width band (`kind:'full'`, windowed exactly as before); **small** sections
  (≤ `cols`) pack greedily left-to-right into a shared one-tile-row band
  (`kind:'packed'`) until the next would overflow `cols`. Each packed cell keeps
  its own header (name + count, wraps to 2 lines in narrow cells; no hairline).
  **Cell gap = the tile gap (12px), not the section gap** — so every tile across
  every row lands on the same column pitch and columns line up between full and
  packed rows. Tile size is unchanged (fixed `--tile-w` px columns = the solver's
  `tileWidth`), preserving tile parity. A packed band is one tile row tall by
  construction, so it maps 1:1 onto a single windowing section — **ADR-404 row
  windowing is untouched**; only the partitioning into bands is new.
- **Breadcrumb** across the top = orientation + fast-travel (tap a segment to jump
  up). No "Browser" root label. Among samples it reads "Drum / Samples / …": the
  Place's `Samples` folder is a real folder of the Place.
- **Hold a folder → load a random preset** from it (`adapter.getRandomPreset`, a
  uniform pick over the whole subtree). **Lock** keeps the browser open
  after a load; otherwise it closes once the pick has been read (below).
  - The gesture is `useHoldPick.svelte.ts` (`HoldPick`), on `use:press` for
    folder tiles and section headers alike. The hold is `HOLD_MS` from
    `actions/pressMachine` (**500ms**; the component's own
    `HOLD_TO_RANDOM_MS` until 2026-11-25). It was 200ms — a bare tap/press
    discriminator — and at that length a progress bar is a flicker, so it wore a
    charge *ring* instead. 500ms is long enough to be read as a gauge, so it now
    takes the **same rising `.hold-fill`** as ClipCentralView's 800ms Delete /
    Replace Inst / Dup Trk gates. One hold idiom across the app rather than two.
  - **The pick is rolled at pointerdown, not at the fire** (`HoldPick.folderPress`), so
    its name can show on the tile *while the bar is still climbing*. That is what
    makes the 500ms a decision rather than a wait: you read what you're about to
    get and can still back out by lifting off early. The fire **awaits that same
    promise** rather than rolling again — the name you read is always the preset
    you get. The name waits `PICK_SHOW_AFTER_MS` (250ms) into the hold before
    showing (the section-header pick's tile lights on the same delay), so a
    tap that drills in never flashes a preset name. On a cold `/api/places/<id>.json` the name may not arrive before the
    fire, and the tile just goes straight to `.picked`; that is the only case
    where the pick is unreadable in advance.
    Speculating on every folder press costs one catalog read that a drill-in
    needs anyway and is cached thereafter. An aborted press discards its pick
    unused — `folderPress` attaches a label-only `.then().catch()` purely so
    that discard can't surface as an unhandled rejection; the real error still
    reaches `loadRandomFromFolder`, which awaits the pick and owns the banner.
  - **Charge** (`.folder-tile.charging`): mounts a `.hold-fill` that climbs the
    tile bottom-to-top over exactly the hold window (duration bound inline from
    `HOLD_MS`, so motion and timer cannot drift) and lands full on the
    fire. `forwards`, so the filled look survives the async pick instead of
    dropping back for a frame. The label carries `z-index: 1` so the rising fill
    passes behind it rather than swallowing it. Three labels compete on the tile,
    most-committed first: the post-fire reveal (`pickedName`), the speculative
    pick showing mid-climb (`chargingName`), then the folder's own name.
    `clearCharge()` retires the fill and the speculative label together — they
    must never outlive each other, or a tile is left named after a preset it
    never loaded.
    The charge **outlives the finger**: a release clears it only when the
    press ended *before* the fire (`info.held` false). Releasing the moment the bar completes
    is the normal way to use the gesture — the fill topping out is the cue to
    let go — and the pick may still be awaiting a cold catalog fetch, so
    clearing on release would empty the tile before the reveal lands.
    A cancel (a pan the browser claims) or 12px of travel follows the same
    rule — past the fire the pick is committed and still owns the tile;
    before it the press aborts with no tap. Drifting off a tile's edge is
    not an abort by itself (the hand-rolled `pointerleave` handler went with
    the move to `use:press`).
    The catch this creates: re-pressing a tile that is still charging assigns
    `chargingFolder` the value it already holds, which toggles no class and
    would leave a `forwards` fill parked at its end state — so that one path
    (and only that one) nulls it and re-arms on the next frame.
  - **Press token** (`HoldPick`'s token, `hold.owns(token)`): `getRandomPreset` awaits a possibly-cold
    `/api/places/<id>.json`, so a press can resolve long after the finger moved on.
    Hold A past the fire, release, press B, and A's late resolution would wipe
    B's charge and label the screen with A's pick. Every visual write in
    `loadRandomFromFolder` is gated on still owning the newest press; the
    *load* is not, because A was genuinely held past its fire and a random pick
    is what that asks for. Same guard `loadCurrentLevel` uses (`navToken`).
  - **Reveal** (`.folder-tile.picked`): the held tile takes the preset grammar
    and its label becomes the preset that loaded, for `PRESET_REVEAL_MS` (750ms,
    declared in the component). **This is the payoff
    of the gesture** — a random pick is the one choice you cannot know in
    advance — so on the random path, and only there, the browser waits out this
    window before closing (`handlePostLoad(PRESET_REVEAL_MS)`). One constant
    governs both the tile's reveal and the close, so they can't drift apart.
    Tapping a preset tile still closes instantly: you picked it, you know what
    it was. Any navigation retires the reveal: `loadCurrentLevel` clears both
    states.
  - **Hold a section header → a random preset from that section** (2026-09-24,
    the user's call). The grouped screen's headers (ADR-403, full-width and
    packed alike — one `sectionHead` snippet) take the same gesture: the same
    `HOLD_MS` fill climbing the header, the pick in the header's name
    slot (count hidden) while it climbs and through the reveal, and the same
    `loadRandomFromFolder` → `commitPresetLoad(preset, PRESET_REVEAL_MS)` tail,
    so lock, replace mode and the linger behave identically. Three differences,
    each forced:
    - **The roll is the section's own presets, not `adapter.getRandomPreset`.**
      Past the depth cap a section's folder is not a node in the catalog tree,
      and `getRandomPreset` falls back to the PARENT when a path doesn't
      resolve — asking it would pick from the whole flattened screen. The
      section is already in memory, so the roll is synchronous and never cold.
    - **The pick lights its own tile while the bar climbs**
      (`chargingPresetPath`: the candidate wears `.loaded` in place of the tile
      actually loaded, so one ring is on screen; a lift before the fire hands
      it back). On iPad the finger holding the header covers the header's
      label — the tile is the readable half.
    - **A tap on a header does nothing** (a folder tile's drills in). Both
      run on `use:press` (ADR-427): `onDown` rolls and charges, `onHold`
      fires, and a release before the hold, a pan the browser claims, or
      12px of travel aborts. The packed cell's header is `position: relative`
      (was `static`) so the fill anchors to it rather than the band.
- **Optimistic close.** A committed pick closes the browser without waiting for
  Live. `commitPresetLoad` closes first and awaits afterwards.
  **Two different waits, and only one of them is dead weight.** Waiting on LIVE
  is: the answer is already committed and the track strip reports it. Waiting on
  the USER is not — hence the random path's 750ms linger above. `handlePostLoad`
  takes an optional delay for exactly that; everything else passes none.
  What makes that safe rather than merely fast:
  - **Nothing is cancelled.** The browser is a sidebar that COLLAPSES; it never
    unmounts, so the awaits run to completion behind a closed browser.
  - **Every browser-state read is hoisted above the close** (replace pin, audio
    load target, vendor). Reading any of them afterwards gets post-close values.
  - **The confirmation moved to the track strip** (`presetLandingStore`), which
    can report after the browser is gone. Two phases: `markPending` at commit —
    the strip glows, dims behind a scrim, spins a ring, and shows the incoming
    preset name; `markLanded` on the prepare ack — one flare that decays as the
    real name arrives from Live. Pending is only reachable when the target track
    *already exists* (replace mode's pin, or the pre-prepped landing pad); a load
    that creates its own track has no strip to mark until the ack, and goes
    straight to landed.
  - **Failure got louder, because it had to.** It used to announce itself by
    ABSENCE — a nack closed instantly while a success held open for 750ms, so
    "vanished without naming anything" *was* the error message. Once both
    outcomes close instantly that signal dies, so both catch blocks now clear the
    pending strip and raise `v3ErrorBannerStore` (`preset-load-failed`), the one
    surface that outlives the close. **Do not remove that banner call** without
    replacing it: nothing else distinguishes a failed load from a good one.

- **A preset tile is one file.** The Places catalog never groups files that
  share a base name, and the loader's random variant pick is gone — tapping a
  tile loads *that* file, every time. `Rock Kit 1` / `Rock Kit 2` are two
  squares. (The type catalogs' `×N` grouped-variant badge went with them.)
- Cross-column drag is gone (no columns). Scale/Key mode is opened externally via
  `browserModeStore.isScalePersistent`, not a rail button.
- Key mode is `ScalePicker.svelte` (the Detected strip, roots, scales) and
  `ScaleKeyControls.svelte` (Following / Locked and Detect, in the bar),
  sharing the request state in `keyDetect.svelte.ts`. It carries a
  **Detect key** button in the bar controls (ADR-446): it sends
  `/looping/v3/session/scale/detect [1]`, the surface reads the launched clips,
  decides the key by votes and sets it, and the answer (`session.scaleDetected`)
  draws a *Detected* strip above the roots — key, band, `· set`, the runner-up as
  a one-tap alternative, the vote ladder as the strip's tooltip and, since the
  iPad has none, unfolded under the strip by a tap on the heading. The strip is
  forgotten on close and on a surface restart (a set load), and `· set` shows
  only while Live's key is still the one the detection wrote. Beside Detect,
  **Following / Locked** (ADR-447) toggles `/looping/v3/session/key_follow`:
  while following, the surface re-detects and sets the key whenever what is
  playing changes. A pick here locks the key without this component saying
  so: the surface turns Follow off when a `scale_root` / `scale_name` write
  arrives from any client (a pick of the key already set included). The
  runner-up chip sends one root, one name and one mode (`applyKey`).
  Turning Follow back on runs a pass immediately. The reasons list is keyed
  by position — two clips can say the same line. The Master
  strip's key band does the same on a 600 ms hold, without the browser.

## The Places (browser-places plan)

The browser's library is Live's sidebar Places under `paths.sidebarRoot`
(Looping's `documentation/browser-places.plan.md`): the only catalog since the cutover
(2026-09-24), which removed the type catalogs, their rail, the `audio-clips`
source and the Phase 4 switch that chose between them.

- **A folder button shows one of the sources Live lists**: a sidebar Place, the
  User Library, one of Live's categories (Sounds, Drums, Instruments, Audio /
  MIDI Effects, Max for Live, Clips, and Packs, every installed Pack as one
  button whose Packs load as files of their own; ADR-493), whose items each name
  their own Pack or the User Library as their load source, or a Collection. The
  button holds the source's `key`, which `index.json` maps to the catalog. One
  the browser has no catalog for (its folder is not on this Mac, or not read
  yet) stays, dimmed, and says so when tapped. A button's color is the player's
  and a label only; a track is still colored by its Place's role. A slot is
  44px to 100px tall; past the 44px floor the sidebar scrolls.
- **`selectedVendorId` is the button's id, `currentVendorId` the adapter's
  `place:<id>`** (`placeVendorId`): two buttons can show one Place, each with its
  own path memory (one spot among presets, one among samples).
- **Loading goes by what the item is**: a sample or clip follows the switch —
  Simpler onto a fresh Simpler, Audio as a clip — and anything else loads as an
  instrument. **Prep** follows the switch: a MIDI track unless it says Audio. A
  replace-clip pick in a Place must be sample-like (`tryReplaceAudioClip`).
- **Tiles**: a plug-in preset names its plug-in under its name; a plug-in that
  is not installed is **greyed and disabled**, with "Not installed" on its
  face (the iPad has no tooltips). An effect preset loads (Effect segment,
  ADR-478): a tap adds it to the selected track's chain, or the scoped pad's,
  through `device/load` with no track prep (`addEffect` →
  `services/chainEffects.addEffectToChain`, which the chain's palette
  chips share, ADR-523), and once Live
  reports the device (named for the file) its central view opens, as a tap
  on its chain cell opens it (`services/effectView`; a drag's load too,
  user 2026-10-26). A MIDI effect (a
  native one, a Max one or a MIDI effect rack, `MIDI_EFFECT_KINDS`) is
  greyed and disabled unless the selected track is a MIDI track, "MIDI
  tracks only" on its face, and `addEffect` refuses one there too (a random
  pick could land on it) (user, 2026-10-26). The stacked label
  (`.has-plugin`, column flex) applies only to tiles that carry one.
- **Nothing outside the rail opens the browser on Effect.** The chain's +,
  a rack chain's + and the Settings choice of the effects folder are gone
  (ADR-548, ADR-550, ADR-551); Vamp's
  own effect tiles still load their files by name from the effects folder
  (`logs/effects.json`, else `catalog.effectsPlace`, else Live's Audio
  Effects, ADR-498); a tile whose file is not there is refused with a banner
  and the chain shows no ghost of it. A button holding only effects opens on
  the Effect segment, whatever segment was on before.
- **The effects Place** (`catalog.effectsPlace`, a Place's sidebar name;
  "Vamp Devices" by default from 2026-10-26 until 2026-10-31; the
  rig named its own shelf, "Audio-Midi Effects", in `constants.local.json`,
  which holds its presets beside Vamp's effects, the only copies since they
  left Vamp Devices on 2026-11-01, ADR-498): one screen (user, 2026-10-26). The server
  lifts every preset in it to its top level, each keeping its own path, and
  leaves out `catalog.effectsHidden` (the Recorder, random-start and their
  plumbing) — `diskScan.tidyEffectsPlace`; the browser draws each folder's
  presets as a headed section under the loose ones (`groupPresetsByOrigin`,
  which at a Place's root takes the folder under the Place). The sections are
  the folders on disk ("just show what's in the folder"; it was grouped into
  Audio Effects and MIDI Effects by kind that morning). The files never
  move, because saved sets point at them by path. The layout rule is in the
  catalog's cache stamp (`EFFECTS_LAYOUT` in `service.ts`): bump it when it
  changes, or a cached build keeps the old layout. Each section, its header
  and its tiles wear the device family its folder's name says
  (`utils/sectionInks`: Distortion the distortion ink, Time time-and-space,
  Tone filter, "Midi Effect" note machinery…); a folder whose name says none
  takes the next family no folder took (user, 2026-10-26). Its rows are
  filled (`packFillSections`, user the same day: "more info, less dead
  space"): sections pack in order into rows of up to one tile more than the
  columns, each row's tiles share its whole width (a subgrid per cell), and
  a section too big for a row splits evenly over rows of its own, its header
  on the first. The solver counts the same rows (`fill`), and bounds the columns by the tiles, not the largest folder (a 6-tile largest folder once capped it at 6 and overflowed the screen). Its folder names are a slim label in the folder's ink over the tiles (`FILL_HEADER_H` 22px, `FILL_SECTION_GAP` 10px), not the 44px header band (user, 2026-10-26). Other Places keep
  `packGroupedSections`: their sections can hold thousands. The server
  catalogs it whether or not a button shows it and flags it in `index.json`
  (`effects`, and `hidden` while none does); the browser shows it only through
  a button (`effectsVendor` is kept for its layout, ADR-550).
  A rail Place's Effect segment works as before.
- **Live preset faces** (2026-10-25, ADR-478; one definition since
  2026-10-26, ADR-479): an effect preset tile whose device type has a control
  in `device-panel/deviceControls.ts` draws that control (`BrowserPresetFace`
  → `presetControl` → `FaceControl`, the drawing the grid tiles and chain
  cells use) at the values its file SAVES, read once the tile nears the
  screen from `/api/places/preset-params` (the server unzips the `.adv`,
  `$lib/server/places/presetParams`, only inside a cataloged Place). A native
  class finds its type by class; a Max device or a rack by the name the file
  gives it; any other rack is its first macro, named as the rack names it. An
  `.amxd` is read too: each Live parameter's `parameter_initial`, by its
  `parameter_shortname`, the name Live gives it (`parseAmxd`). A slider face is drawn soft under the tile's name, with a full-ink
  line at its level so a preset saved at 0 still shows a slider. A tap loads
  the preset as saved; a drag loads it and sets the finger's values on the
  device THAT load lands (`services/presetDragLoad`, found by class + the
  preset's name, which Live gives the device; a Max device's parameters
  resolve by name on it). Measured on the rig: Disco Filter dragged right and
  up landed at 0.623 / 0.745 where the file saves 0.3095 / 0.4453. How each
  file's saved values map onto the LOM was measured
  (`docs/reference/live-api-measurements.md`, "A device preset's saved
  values"); Live's own rails where the file is in display units are
  `presetCurves.ts`, generated from `owner/probes/preset_rail_sample.js`.
- **Coloring**: a preset from a Place carries its Place's role (`Preset.role`,
  stamped by the adapter) and passes it to `trackColoring` as `placeRole` — the
  answer outright, since a Place's `<Place>/<folders>/…` path would be read
  wrong by shape. A sample or clip from a Place is colored audio and records no
  role (`audio: true`), as the audio source's always were.
- **Recent reads through the alias map** (`recentThroughAliases`): an entry
  recorded in the old vendor tree shows and loads as its Sidebar copy, and one
  whose file lies in a Place takes that Place's role.
- **Loads of Sidebar paths need Live to have been restarted since the copy**:
  the surface's `BrowserCache` walks the User Library once per surface lifetime.

## Component layout

| File | Role |
|------|------|
| `slideOut.svelte.ts` | The folders a sidebar button slides out (ADR-585): the finger's state, and where the squares go. |
| `SidebarRail.svelte` | The sidebar (ADR-579): Record or the X and Lock, the player's buttons. |
| `SidebarButtonIcon.svelte` | An audio button's icon, here and in Settings → Sidebar. |
| `placeDefault.ts` | A button's patch loaded by the tap that opens it (ADR-577): onto which track, when not at all, and one load at a time with the last button tapped next. |
| `DrillDownBrowser.v6.svelte` | The browser beside the sidebar. Breadcrumb bar + stage; category/folder/preset/scale rendering; load/random/close handlers (`loadPreset` and `loadRandomFromFolder` share one `commitPresetLoad` tail, so the replace-mode pin applies to both); the adaptive-grid `ResizeObserver`. **Preset grids are row-windowed (ADR-404):** only the viewport's rows (±3 overscan) are in the DOM — rAF-gated `onscroll` + `computeVisibleWindow`/`computeGroupedVisibleWindow`, padding spacers keep scroll geometry pixel-identical, `overflow-anchor: none` on both scrollers. Leaf listings are fetched **uncapped** (`getPresets(…, Infinity)` — the old default limit silently hid audio files past 200). Folder grids stay unwindowed (counts bounded by catalog structure). |
| `BrowserPresetWaveform.svelte` | **Audio sample tile waveform (ADR-401).** Presentational canvas behind a preset tile's label (`z-index:0`, `pointer-events:none`). Prefers the **baked thumbnail** on the preset (`preset.peaks`, decoded via `$lib/utils/waveformThumbnail`, zero network), else lazily live-fetches full peaks from `clipWaveformService`. Both paths are **IntersectionObserver-gated** so a folder of hundreds of tiles only decodes/fetches the handful on screen — the browser is the one surface rendering *many* waveforms at once. Renders **unipolar** (bottom-anchored, 256 bins, gentler 0.85 curve, pixel-snapped columns — no seams), unlike the bipolar-with-playhead strip/Simpler; decoded-PCM thumbnails carry RMS rather than min/max (ADR-401 Revised). Rendered per-tile in `DrillDownBrowser` only when `ui.browser.audioWaveforms` is on **and** the tile is an audio file type (so instrument tiles never draw). |

## Utils (`utils/`)

Pure/stateless helpers, unit-tested under `src/__tests__/unit/utils/`:

| File | Role |
|------|------|
| `drillDownModel.ts` | **Pure.** `screenKind` (folders vs presets vs categories), `buildCrumbs` / `pathForCrumb` (breadcrumb math), `replaceLanding` (ADR-441 — what a replace-instrument open does with its catalog answer: `land` on the patch's folder, `reskin` a pane that was among samples back to the Place's presets, or `none`), `computeGridLayout` — the shared adaptive tile-grid solver (picks column count for comfortable, roughly-square, fully-packed tiles that fill the stage and scroll only when they'd shrink below the min tap size) — plus the ADR-403 pair: `groupPresetsByOrigin` (recovers each flattened preset's origin subfolder from its `path`, right-anchored non-contiguous match of `currentPath`; loose bucket first, named groups alpha) and `computeGroupedGridLayout` (sectioned variant of the grid solver, identical scoring/weights so grouped tiles match plain-grid tiles exactly in the scrolling regime), `packGroupedSections` (ADR-409 — bins sections into `full`/`packed` row-bands so small sections share a row; big sections keep their own), and the ADR-404 windowing set: `computeVisibleWindow` / `computeGroupedVisibleWindow` (row window + spacer pads from the solver's exact geometry; grouped variant also collapses whole off-screen sections and always keeps a partially-visible section's sticky header renderable) with `windowsEqual` / `groupedWindowsEqual` (skip state writes when the window didn't move). Tested — including the invariant that windowed DOM height equals full-render height at every scroll position. |
| `presetLoader.ts` | Preset load orchestration: `TrackPrepManager`, `loadPresetWithVariant`, `loadAudioClipFromPath`, `replaceAudioClip`. A sample or clip picked in a Place is colored audio with no role (`audio: true`); a preset passes its Place's role (`placeRole`); a Recent sample replay is colored from its own path. **Prep on commit (ADR-397):** `selectCategory` marks ready without prepping; `preprepForCurrentMode` preps a landing-pad track for MIDI/Simpler modes (`prepareTrack('instrument')`) on each drill-from-root (`enterFolder`) and each switch tap (`setBrowseMode`) — liberal by design, since Python's create-or-reuse reuses an empty track and only creates a fresh one once the prepped one is dirtied. Audio mode + folder-less roots + Recent still prep at load time. `loadTarget` (the Simpler vs Audio arm of the browse switch) branches a picked sample: `clip` → `loadAudioClipFromPath` (raw → `prepareForPreset('audio','')` + `clip/load_file`; `.alc` → `prepareForPreset('audio', alcPath)`, Browser creates the clip's track, metadata preserved — ADR-394) then adds to Recent; `simpler` → `loadCaptureIntoSimpler` (a Simpler inserted on a fresh MIDI track; auto-adds to Recent). Recent audio entries carry `loadTarget` so re-selection replays them identically. |
| `vendorModel.ts` | **Pure.** Vendor lookups (`findVendorById` / `findVendorByVendorId`), `BrowserVendor`, `VENDOR_BUTTON_INDEX_OFFSET`, `SPECIAL_BUTTON_TYPES`. Tested. |
| *(deleted)* `revealController.ts` | Held the reveal-then-close timer. Retired with the optimistic close — there is no delay left to own, and its `scrollPresetIntoView` had already been dead (it queried an attribute nothing emits; see the code-quality audit). `PRESET_REVEAL_MS` moved into the component. |

## Stores

`stores/v6/browserNavigationStore` (per-vendor nav state, `currentPath`,
`loadedPresetPath`; `selectedVendorId` = sidebar *button*, `currentVendorId` = the
vendorId the adapter keys on;
plus the per-button path memory `rememberPath` / `getRememberedPath` /
`forgetPath` / `forgetButton`, null where nothing is remembered, keyed by the exported `rememberedPathKey` and cleared with the nav
state), `browserModeStore` (persistent / replace / scale / lock + `sourceMode`
and `audioLoadTarget`, both persisted and resumed on each open — ADR-397, no
MIDI reset; `replaceInstrumentPresetPath` is the pinned track's patch at arm
time, which is where a replace opens — ADR-441). The top-bar `[Instrument |
Simpler | Clip | Effect]` switch reads/writes these via the `browseMode`
projection (`get browseMode` / `setBrowseMode`): `midi`↔instruments,
`simpler`↔audio+simpler, `audio`↔audio+clip, `effects`↔instruments+`browseEffects`
(persisted too; a replace clears it) — one control over the orthogonal fields
(ADR-397).
`sidebarStore` holds the sidebar's buttons (ADR-579), read from the Mac
(`/api/sidebar`, saved in `logs/sidebar.json`) on mount, on every
`bridge-resync` and when the Mac says they changed.
(`browserGestureStore` was gesture-only and was deleted with the old browser.)

## Grid layout

`computeGridLayout` is the single source of truth for BOTH folder and preset grids.
The component measures the stage (`ResizeObserver`) and feeds the stage size and
the screen's counts to `browserGridLayout` (drillDownModel), which picks the
solver and the comfort constraints; the solver returns `{ columns, rows,
scrolls, tileWidth, tileHeight }`, applied via `--cols` / `--tile-h`. The tile
gap, padding and header sizes are `BROWSER_GRID` there. Row windowing is
`useVirtualWindows.svelte.ts` (`VirtualWindows`), fed the same geometry.

Two comfort profiles live in drillDownModel: `FOLDER_COMFORT` (`minTile` 150,
`minTileHeight` 110) for the folder grid, and the denser `PRESET_COMFORT`
(`minTile` 112, `minTileHeight` 92) for preset grids — a leaf can hold thousands
of patches, so scan density beats tile size there. Both use `targetAspect` 1.5.
The preset floors are what `.preset-tile`'s tighter padding and `.tile-name`'s
`clamp()` floor are sized against; move one and re-check the others.

## Ordering

Folder + preset order is **baked alphabetical at generation time** in
`scripts/generate-places-catalog.ts` (ADR-391) — the runtime adapter reads key
order as-is, no runtime sort. The sidebar's buttons are in the player's own.

## Rules

- **Touch-first.** The sidebar is on `use:press` / `use:drag` (ADR-427): a button
  fires at touch-down, and on release where the sidebar scrolls. The close X
  closes on the full tap, so it can never fall through and start a recording.
- Config/timings come from `$config/constants.json` and the module consts; don't
  hardcode duplicates.
- Use `$lib/utils/logger`, never `console.log`.
