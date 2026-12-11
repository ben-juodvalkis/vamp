# Toggles & Gated Behaviors

A map of everything in the system that turns on/off based on a **user
switch**, an **automatic condition**, or a **combination** of both. Use
this to answer "why did (or didn't) X happen just now?". Whether a whole
bespoke subsystem exists on this machine (the TotalMix monitor link, the
Max Utility patch, the expression pedal) is a coarser, config-level switch: see "Feature switches" below.

Two kinds of switch appear throughout:

- **Manual toggles** — user-set flags (`auto_arm`, `move_volume_knob`,
  `auto_capture`, `key_follow`) on the surface
  (`SessionSettingsComponent`). `auto_arm` / `move_volume_knob` default
  **on** and **persist** across set loads / Live restarts
  (`logs/session-settings.json`); `key_follow` (ADR-447) is **on at every surface
  start and not persisted** — a lock, the surface's own when a hand sets the key
  included, lasts until Live restarts or a set loads; `auto_capture` defaults to the
  **launch mode** (ipad→on, dev→off) and a user override is held by the
  **bridge** for its process lifetime (ADR-405) — it survives set loads and
  Live restarts, and resets to the mode default when `npm run dev`/`ipad`
  restarts. See "Manual toggles" below.
- **Automatic conditions** — runtime facts the surface derives:
  - `server_present()` — is a bridge (`npm run dev`/`ipad`) alive? (heartbeat within the grace window)
  - `is_ipad_present()` — is that bridge specifically `npm run ipad`? (heartbeat `mode == "ipad"`)

Some behaviors compose the two. The composition helpers are pure,
testable free functions in
`surface/components/ServerPresenceComponent.py`:

| Helper | Condition | Gates |
|---|---|---|
| `compose_auto_arm_gate(settings, presence)` | `auto_arm` **AND** `server_present()` | arm-follows-selection |
| `compose_capture_gate(settings, presence)` | `auto_capture` (default seeded from `is_ipad_present()`) **AND** `server_present()` (ADR-565) | auto-record + save-as |

Gates are **pulled at the moment a behavior would fire** (never cached),
so flipping a switch or quitting the server takes effect immediately.

---

## The behaviors

| Behavior | Fires when | Gate | Owner |
|---|---|---|---|
| **Arm-follows-selection** — selecting a track arms it (and disarms the previously auto-armed one) | track selection changes | `auto_arm` **AND** `server_present()` | `ExclusiveArmComponent` |
| **Loop pedal → tap / hold** — any loop pedal, on any MIDI input, fires the foot gestures (ADR-538) | a press of a learned pedal | the **loop pedal** setting (Settings → Controllers → Pedals: on/off, Learn adds a pedal, Forget; `logs/pedals.json`); with nothing learned and no `midiPedals` seed there is none. A latching pedal taps on every stomp and never holds | the bridge's `handlers/pedals.js` → `FootTriggerComponent` |
| **Expression pedal → the wah** — the pedal's sweep and toe switch drive (and summon: toe press or full heel-to-toe rock) the **Wah** on every track, audio or MIDI (ADR-555; a MIDI track got MidiWheels' mod wheel under ADR-445, 2026-09-19 to 2026-12-01). The Pedal view's Wah button also puts one on, its hold takes it off | `/looping/v3/wah/{engage,freq}` gesture | automatic: whether the selected track carries a wah | `WahPedalComponent` |
| **UI track create/prepare → arm** — loading a preset onto a new track arms it | track prepare/create | `auto_arm` only | `TrackPrepareComponent` |
| **Move volume-knob** — Ableton Move encoder sets selected-track volume | `volume_relative` msg | `move_volume_knob` only | `SelectedTrackComponent` |
| **Move drum-chain knob** — second Move encoder sets the selected drum-pad chain's volume on the selected track's drum rack (ADR-412) | `drum_chain/volume_relative` msg | `move_volume_knob` only | `SelectedTrackComponent` |
| **Auto-record on play** — arm arrangement record when transport starts | transport start | `auto_capture` (default: ipad→on, dev→off) **AND** server present | `PerformanceCaptureComponent` |
| **Save-as on stop** — pop Live's Save As dialog when transport stops, only for a take of `minSaveTakeMs` (30 s) or more | transport stop | `auto_capture` (default: ipad→on, dev→off) | `PerformanceCaptureComponent` → bridge |
| **Start-marker rewind on stop** — park the Arrangement start marker one bar before `song.last_event_time` (floored to a bar line) so the next Play continues the take instead of restarting at bar 1 | transport stop | ownership (`_armed_by_us`) — this component armed the take | `PerformanceCaptureComponent` |
| **The key follows the loops** — `KeyDetectComponent` re-runs the ADR-446 key analysis whenever what is playing changes (a launch, a stop, a delete, a finished take, a moved loop, a note edit — `PlayheadComponent`'s change hook) and writes per `follow_decision`: a key the loops' notes are outside of is replaced; a fitting key stays after a stop or an edit and moves after a new loop on a sure answer, or a plausible one when the key is not Follow's own (ADR-447). | one coalesced pass ~300 ms after a launch, stop or take, ~1.5 s after note changes | `key_follow` only (default **on**; a key picked from the interface, or changed inside Live with no redo waiting, turns it off) | `KeyDetectComponent` |
| **Permute engine** — the surface runs every thin Permute device's two step sequencers (pitch / mute / chance / temperature on the playing clip) and emits their step lights (permute ADR-020); since ADR-435 also a Permute inside a Drum Rack pad's chain, which drives that pad alone (per-pad octave, its own notes' mute and chance, Temperature inert) and composes with the track's | every drain-pump tick while the transport runs | none — always on (the `sequencer_engine` switch went 2026-09-26) | `SequencerComponent` |
| **Permute mute gate** — the mute lane's state goes straight to a `udpreceive` inside a Max device on that track (`/looping/permute/gate`, `osc.permuteGate` 11030), so a device can gate what it *plays* instead of the surface writing a parameter and putting an undo step on Live's stack per transition. Track-level Permutes only; receivers fail **open** after ~2.5 s of silence, and the surface re-states it every second | mute-lane transition, every restore, 1 s heartbeat | `osc.permuteGate` present in `constants.json` (absent → never spoken, every receiver opens) | `SequencerComponent` → `Skaka Metronome Picker` |
| **Metronome pattern auto-pick** — the Skaka Metronome Rack's pattern follows the tempo and meter (16th below 110, 8th below 130, quarter otherwise, 6/4 in 3/4 or 6/4 above 160; both bounds exclusive) | tempo or meter change | macro 1 on **Auto** (picker state 0) — the four pattern cells force instead | `skaka_pattern_pick.js` inside the rack's **Skaka Metronome Picker** (M4L), NOT the surface or the interface |

Note the deliberate split on `auto_arm`: only **arm-follows-selection**
also requires the server to be up (as auto-record does, ADR-565). The foot pedal, UI prepare, and
move-knob are hardware/explicit performance gestures — they honor the
manual `auto_arm` switch but not server presence.

The three capture behaviors gate on the `auto_capture` toggle, and Play
arms only while the server is up (ADR-565): quit Vamp and Play records
nothing; relaunch it and auto-record returns with the toggle unchanged. Its
**default** is the launch mode — seeded from `is_ipad_present()` on the
first heartbeat (ipad→on, dev→off), so out of the box they fire under
`npm run ipad` and stay silent under `npm run dev`, as before. But the
toggle is overridable from any client (web UI or the `owner/apps (Vamp for Mac)`
utility): a dev session can force capture on, an ipad set can force it off.
An override **holds across set loads and Live restarts** — the bridge
remembers the last client write and replays it over a rebuilt surface's
mode re-seed (ADR-405) — and resets to the mode default when the dev/ipad
script restarts. Because the gate is only checked on the **play edge**,
cleanup on stop is ownership-based — a take armed while the toggle was on
is always disarmed, offered for save, and has the start marker rewound
even if the toggle flipped off mid-take.

---

## Manual toggles (SessionSettingsComponent)

In-memory bools, wire shape `[0|1]`. Set from the UI (or any client),
queryable, and re-seeded to a fresh UI on handshake.

| Toggle | Set address | Query address | Default | Persisted? | Getter |
|---|---|---|---|---|---|
| `auto_arm` | `/looping/v3/session/auto_arm` | `…/auto_arm/query` | on | ✅ disk | `should_auto_arm()` |
| `move_volume_knob` | `/looping/v3/session/move_volume_knob` | `…/move_volume_knob/query` | on | ✅ disk | `should_handle_move_volume_knob()` |
| `auto_capture` | `/looping/v3/session/auto_capture` | `…/auto_capture/query` | launch mode (ipad→on, dev→off) | ✅ bridge-lifetime (ADR-405) | `should_auto_capture()` |
| loop pedal | `/bridge/pedals/enabled` (and `…/learn`, `…/forget`) | — (state on `/bridge/pedals`) | seeded from `midiPedals` (`footSwitchCC`, `pianoPedalCC`), else **none** | ✅ disk, `logs/pedals.json` | the bridge (`handlers/pedals.js`, ADR-538), not the surface |

**Persistence.** Live reconstructs the whole Control Surface on every set
load, so a naive in-memory toggle resets each time. `auto_arm` and
`move_volume_knob` are therefore persisted to
`<repo>/logs/session-settings.json` (written on change, reloaded on
`__init__`) — a user override survives set loads and Live restarts. A
missing/corrupt file falls back to the defaults (both on); if the repo root
can't be located the component runs in-memory-only.

`auto_capture` is deliberately **not** persisted to disk on the surface: it
re-seeds from the launch mode on every init
(`SessionSettingsComponent.seed_auto_capture_default`, driven by
`ServerPresenceComponent`'s `on_first_mode` callback — ipad→on, dev→off), so
switching dev↔ipad resets it to the mode default rather than silently
reusing a stale cross-mode value. Before the first heartbeat it reads `off`
(dev-safe). Surface-side, a user write commits and holds until the next
surface teardown; the mode seed can't clobber a deliberate override.

Because a set load *is* a surface teardown, the surface alone would reset
an override on every set load — so the **bridge** carries it across
(ADR-405, `interface/bridge/handlers/autoCaptureOverride.js`): it remembers
the last WS-client write on the set address for its process lifetime and,
whenever the surface emits a conflicting value (the fresh surface's mode
re-seed arrives ~2s after a set load), writes the remembered value back.
The replay lands as a normal user write, committing the rebuilt toggle.
Net semantics: an `auto_capture` override survives set loads and Live
restarts and resets to the mode default exactly when the dev/ipad script
restarts — which also keeps the original dev↔ipad staleness guarantee,
since switching modes means restarting the script.

---

## UI display toggles (uiPrefsStore, browser-only)

Persisted localStorage flags that shape the **surface layout only** —
they carry no Live state, never reach the wire, and are per-browser (an
iPad and a Mac can differ). Read via `uiPrefsStore`; nothing on the
surface knows they exist.

| Toggle | Storage key | Default | Gates | Set from |
|---|---|---|---|---|
| `sessionMode` | `uiPrefsStore.sessionMode` | off | Session clip-grid section — main-area section 2, scene rail in the matching sidebar row (ADR-415/416) | **CLIPS** button, SystemCentralView → Sections card |
| `showFxGrid` | `uiPrefsStore.showFxGrid` | **on** | FX-grid section — main-area section 4, clip loop brace in the matching sidebar row | **FX** button, SystemCentralView → Sections card |
| `showTransportHeader` | `uiPrefsStore.showTransportHeader` | off | Slim transport header across the top (tempo, transport, STOP ALL, time signature, metronome). **Independent of the section toggles** — any combination is legal | SystemCentralView → Sections card |

**No longer switches (Ben, 2026-09-26):** the central view
(`showCentralView`, was VIEW), the flipped stack (`flipLayout`, FLIP,
ADR-421), the Drum Rack view's pad column (`showDrumPads`, PADS) and the
strips' device band (`showDeviceBand`, INST). All four were default on,
and each is now always on: `uiPrefsStore` still answers them, with
`true`, so the layout code reads them unchanged, and an older install's
stored `'0'` is ignored. The Sections card lists Header · FX · Clips,
top to bottom, the order they sit on the screen. The Solo row (and the
per-strip Solo button it showed) went 2026-10-01: two fingers on a strip
solo it.

### The section stack (ADR-416)

CLIPS and FX are independent switches on a fixed stack of sections,
top to bottom (unflipped): **track strips** and the **central view**
(both always on) · clip grid · FX grid, in their stack order strips ·
clip grid · central view · FX grid. A toggle adds or removes a whole
section and the visible ones split the height evenly — from two sections
to four. Nothing swaps places, and every combination is legal. The
default is CLIPS off, so a fresh install lands on the familiar three:
strips, central view, FX grid.

`showFxGrid` defaults **on**, so it reads inverted from storage: only an
explicit `'0'` turns it off.

### Flip (ADR-421)

`flipLayout` reverses the stack's **order** and nothing else: FX grid on
top, central view, clip grid, track strips against the bottom edge of the
screen — where, on a 12.9" iPad on a stand, the hands actually are. The
right sidebar takes the same reversal, so its rows (the mini session ·
scene rail · quantize · loop brace since ADR-469) still line up row for row with the main area. Inside each
strip only the name band moves (to the foot of the card); Clip stays above Permute, because that pair is a
reading order rather than a stack.

Order-only is what makes it cheap: `flex-direction: column-reverse` (and
one `order: 1`) leave every flex share, gap and measured row pitch
ADR-415/416 depends on exactly as they were, so nothing has to be
re-derived and a capture with the switch off is bit-identical to the
pre-flip build. Five things deliberately stay put — the Solo button, the
clip grid's stop row, the scene rail's footer, the transport header and
each card's own top-edge treatments — see the ADR for why each one. The
TotalMix strip is no longer a row of that sidebar section at all: it
rides inside the master column's key block (2026-08-31), which puts it
under the key band on the very bottom edge under the flip, and leaves
the master fader the same two thirds every track card takes.

Scene rows and clip-grid rows never mirror: scene order is music, not
chrome.

### The mini session column

The mini session column is not a section of its own: it is the right
sidebar's first row, level with the track strips (ADR-469, 2026-10-24;
the leading column of the Clip view's rail before, and the master strip's
row until then), so it never changes `visibleSectionCount` and never
resizes the scene window. It is `MiniSessionGrid`: the **selected**
track's clip column, rendered by the same `SlotGrid` the full grid uses
but with its own gestures (a tap fires, a hold highlights and opens the
Clip view), and a stop button a strip's name-band tall. With Main
selected it is the scene launch buttons and a global stop.

**It has no switch of its own.** `uiPrefsStore.miniSessionActive` is
simply `!sessionMode` — full grid up, or clips in miniature, never
neither. It did have a `showMiniSession` pref, and the only layout that
pref could buy was "no clips visible anywhere", which is not a layout
anyone wants; it was retired along with its storage key (a stored `'0'`
from an older install is now ignored, pinned by a test). The negation
rather than "always" is load-bearing twice over: with CLIPS on the mini
would repeat a column already drawn under its own strip, and both would
be driving the one shared `sceneWindowStore` window. That window is
also why the full `SceneRail` and `MiniSessionGrid` are never mounted
together (the mini's Main face is the rail's mini mode, inside it) — the
two effects the rail owns (persisting the offset clamp and keeping
the pedal's row on screen) have to run in either layout, so the mini runs
them for the layouts it owns.

The cells' actions are shared code (`components/v6/tracks/composables/
slotActions`, called by `TracksPanelV6` and the mini); the gestures are
deliberately not: the mini fires on a tap and aims the **foot pedal** on a
hold, where the full grid aims it on a tap and fires from a cell's strip
(ADR-469).

**Where the switches live.** The **Sections** list in the master-track
central view (`SystemCentralView`), three rows ordered the way the things
they control sit down the flipped screen: Header (top edge) · FX · Clips. Each row says its name and its
state (an On/Off chip), the Settings page's grammar (2026-09-26).

They started at the foot of the *right* sidebar, but every row over there
is level with a main-area section, so they always had to ride inside one;
in the CLIPS-only layout the only row left was the scene rail's footer,
which is exactly one scene-row pitch and could not hold them beside STOP
ALL once the window grew to 8 rows. They then spent a while at the top of
the browser rail (left sidebar), sharing the record button's slot.

The central view is always on, so nothing has to bring it back (a VIEW
switch once lived inside the section it hid, and three gestures turned it
back on; they went with it).

**The scene window scales with the count.** The clip grid's section is
`1/N` of the height, so switching sections off makes it taller — and
`sceneWindowStore` spends that height on more scenes rather than taller
cells: **4 sections → 4 scene rows, 3 → 6, 2 → 8**. The mapping is
`visibleCountForSections()` (pure, tested), fed by
`uiPrefsStore.visibleSectionCount`; the grid and the scene rail both read
the one derived `visibleCount`, so they cannot disagree. Row pitch stays
~48–56px on a 1024px-tall iPad across every configuration.

---

The getters are handed to the gated components as callables, so they
never read a stale snapshot.

**On the UI side all four are bidirectional.** They mirror into
`session.svelte.ts` (`_autoArmEnabled` / `_moveVolumeKnobEnabled` /
`_autoCaptureEnabled`, fed by `v3Session.ts`), are read locally by
`trackArming.ts` to skip the UI-side arm send when `auto_arm` is off,
**and are written back** from the **Behavior** card in
`SystemCentralView` — the master track's central view, reached by
tapping the master strip. The first three are the same addresses the
`owner/apps (Vamp for Mac)` utility uses, so the two surfaces are interchangeable and
each sees the other's flip via the echo.

**There is no `sequencer_engine` switch any more (2026-09-26).** It was a
switch-over gate between the old fat Permute, which carried its own engine
in Max, and the thin one (`Vamp Devices/Permute/`), which has no code
and is played by the surface's `SequencerComponent`. The engine now always
runs and the fat device's step ingest is gone, so a set still holding a fat
Permute must have it swapped for the thin one — with both, the same clip is
shifted and muted twice.

Those writes are **echo-confirmed, not optimistic** (unlike the
metronome button beside them, which is a LOM attr Live answers for).
These are surface-side bools with no LOM round trip: a write sent
mid-set-load — old surface torn down, new one not yet up — reaches
nobody, and an optimistic flip would leave the button claiming a
behavior changed when it didn't. Same reasoning as the menu-bar app's
checkmarks; the echo lands in ~90ms.

---

## Feature switches (config/constants.json → `features`)

The coarsest switch in the system: whether a bespoke subsystem exists on
this machine at all, so one codebase runs as the owner's rig and as a
general edition on stock Live Suite (`docs/plans/general-release/audit.md`
§7b). Read **once, at bridge start** (`interface/bridge/utils/features.js`),
so flipping one takes a bridge restart and never an iPad rebuild; every
client hears the snapshot as `/bridge/features` (wire-protocol §2.13) on
connect, on change and with the 5 s ping.

- **Only an explicit `true` is on.** A missing switch, `false`, or a value
  that is not a boolean is off; a non-boolean or an unknown key is logged
  rather than dropped. This is deliberately the opposite of the older
  blocks, where deleting `midiPedals` or `devices.wah` brings back built-in
  defaults instead of turning the subsystem off.
- **Enabled, then available.** Off: the UI draws nothing for it. On but
  not yet available: drawn greyed out and inert, saying why — the swap
  pill's grey-with-a-reason. On and available: live. A feature the bridge
  has not named reads as off in the UI (`bridgeStatus.feature()`), so a
  Mac without the hardware never flashes its controls.

| Switch | Off | On — unavailable until | Readers |
|---|---|---|---|
| `totalmix` | No TotalMix sockets (9003) and no startup bootstrap on 7001; no `osc.totalmix*` block is read; nothing about a mixer is logged. No status-strip mirror. | TotalMix answers on either OSC controller: the startup bootstrap's read of controller 1, or any packet on Global OSC (controller 3). The reason reads `Waiting for TotalMix` until the bootstrap ends, then `TotalMix not answering`; `TotalMix config missing` when the switch is on and an `osc.totalmix*` block is not. Once available it stays so: the mixer sends no heartbeat, so its going away cannot be seen. | `enhanced-osc-bridge.js` (link, ports, bootstrap); `bridgeStatus.isFeatureOn` / `unavailableReason` in `layouts/default/Layout.svelte` |
| `midiControllers` | The bridge ignores the Move's ports (ADR-537): no Move pad hold, no Move track-volume or TotalMix knobs. The pedals are not part of it: the bridge opens every MIDI input in every edition for them (ADR-538). Settings (behind the gear in the System view) draws no **Move Knob** switch. Max is never opened either way: the standalone Max Utility patch it replaced is history. The on-screen pitch/mod wheels do **not** hang off it (`MidiWheels.amxd` through the surface, `/looping/v3/wheels/*`). | Once the bridge has opened the MIDI inputs; `MIDI library missing` when `@julusian/midi` is not installed, `MIDI controller config missing` without the `midiControllers` block. | `enhanced-osc-bridge.js`, `handlers/midiControllers.js`; `ControllersSection` |
| `menubar` | Neither `npm run dev` nor `npm run ipad` builds or launches the menu-bar app (`owner/apps (Vamp for Mac)`): `scripts/launch-menubar.sh` exits at once, and `setup-ipad.js` never calls it. Nothing else changes: the app only mirrors toggles the System view has. | Never: the app is only ever a client, so on reads as available. | `scripts/launch-menubar.sh`, `scripts/setup-ipad.js` |
| `axHelper` | The bridge builds no helper client, dials nothing and sends no `/bridge/ax_helper`; a stray Reverse, Group or swap request is answered `ax-helper-down`; `npm run ipad` never opens Live's Save As dialog. The clip view draws no **Rev** (to Simpler takes the column) and no **Group** (Dup Trk takes the column), and a held Drum Sampler pad's pill steps the kit instead of Live's similar samples. | The helper is connected and trusted. Greyed out meanwhile, with `AX helper not running` or `AX helper needs Accessibility`; unlike the others it goes back when the helper does. | `enhanced-osc-bridge.js`; `ClipCentralView`, `useInstrumentSwap` |
| `liveMeters` | The bridge drops `/meter/watch`, `/meter/reduction` and `/meter/spectrum`; the Glue's view draws no gain-reduction bar, its chain cell's needle follows the threshold, and the Auto Filter's and Channel EQ's cells draw no spectrum (ADR-541). | Vamp for Mac has sent one reading. Meanwhile the Glue's bar draws, with the reason the app gives once it answers (`Allow Vamp in Screen Recording`, `Not in Live's device view`, `Live is hidden`); a spectrum draws nothing until it has bands. | `handlers/liveMeters.js`; `liveMeterStore`, `ReductionMeter`, `ReductionNeedle`, `SpectrumFill`, `ControlTile`, `GlueCentralView` |
| `expressionPedal` | The bridge sends no wah message from the toe switch or the sweep, and the Pedals card draws no wah rows nor takes their Learn (ADR-538); the `/looping/v3/wah/*` OSC wires stay. The Wah has no other way to be played (its view, `WahCentralView`, opens from the chain only on a Wah the track holds). The loop pedal is **not** part of it: that is everyone's (below, "Pedals"). Since ADR-538 the surface does not read it. | Never: on reads as available. | the bridge's `handlers/pedals.js`; `PedalCentralView` |

Still to come (`docs/plans/general-release/plan.md` §4): `pluginFx`, a
row here once it is wired. The capture recorder is **not** a switch (decided
2026-09-27): every edition has it, since it needs only Max for Live. It rides
`/bridge/features` as `captureRecorder`, always enabled and available from
the start, since REC loads Vamp-Capture onto the track it records when that
track has none (`interface/bridge/handlers/captureRecorder.js`,
wire-protocol §2.15). REC, the on-screen wheels and Permute in + Effect do
hide while Live can reach no Vamp Devices folder, as a Place or in the User
Library (ADR-500, ADR-501): the page reads `m4lDevices.place` from `/api/places/list`
(`effectSources.vampDevicesAvailable`), counting it there until it is read.
Two names from §7b's first list will not become switches: the Skaka view
already appears only for a rack whose first macro reads "Pattern N", and
Permute's Place becomes an onboarding step. (`move` folded into
`midiControllers`: the Move reaches the surface only through the bridge's MIDI inputs.
`footSwitch` never became a switch: any MIDI pedal is anyone's, so it is
a user setting with Learn — below, "Pedals".) The tracked `config/constants.json`
leaves every switch off; the rig's `config/constants.local.json` turns them
on.

### Pedals — a user setting, not a feature switch (2026-09-26, ADR-538)

The Settings page's **Pedals** card (behind the gear in the System view,
Controllers): the **loop pedal** — on/off, every learned pedal shown
(`CC 23 · Ch 10`, `· Latch` for a latching one), a dot filled once one has
been heard, **Learn** (adds a pedal: the next CC above 64 on any input but
the Move, momentary or latching told apart by whether its release follows
within 1.5 s) and **Forget** — and, while `expressionPedal` is on, the wah's
**toe switch** and **sweep**, each with Learn. The bridge owns it all
(`handlers/pedals.js`), persists it to `logs/pedals.json`, and seeds it from
`midiPedals` only when nothing is saved; with no seed there is no pedal.
Until ADR-538 the foot switch was the surface's (`FootSwitchComponent`,
learned on Vamp's Input in Live) and the wah's CCs were claimed there too.

---

## Catalog-generation flags (config/constants.json → `catalog`)

They shape the Places catalog the Places service builds
(`interface/src/lib/server/places/service.ts`; before 2026-09-26
`scripts/generate-places-catalog.ts`, which `npm run dev` / `npm run ipad`
re-ran on every start). The tuning is part of each catalog's stamp, so an
edit lands on the next rebuild the service runs (a tick, a `Library.cfg`
change, an index write with the index source, or `POST /api/places/rebuild`),
not on reload. `source` picks the reader, `disk` or `index`.

| Flag | Default | Shapes |
|---|---|---|
| `maxFolderDepth` | 2 | Folder-nesting cap in every Place (ADR-392/403): a folder at the cap absorbs everything below it, and the browser re-groups the flattened presets under their origin folders. A Place's `Samples` folder is exempt and keeps full nesting. |
| `places.<Name>` | Bass and Perc carry `flattenFolders` | Per-Place tuning, keyed by the Place's sidebar name: `maxFolderDepth` (overrides the global), `flattenFolders` (ADR-408, collapse a branch below the cap; paths are `<Place>/<folder>`), `keepNestingFolders` (ADR-420, exempt a branch from it; breadcrumb label chains; a keep entry wins over a flatten entry and the cap), and `role` (the track role and color a load from the Place records; by default read from the Place's name, `null` for none). |

The type catalogs' flags — `groupVariants`, `flattenAudioVendor`,
`mergeAudioIntoInstruments`, `oversizeLeafWarn`, `skipVendorFolders` and the
vendor-qualified global `flattenFolders` / `keepNestingFolders` — went with them
at the browser-places cutover (2026-09-24). The Places catalog never groups
files by base name, so a tile is always one file, and the **folder-hold →
random preset** gesture (`adapter.getRandomPreset`, a uniform pick over the
folder subtree) is the only random pick.

---

## Session / transport toggles (SessionComponent)

Live song attributes that are **both observed** (emit on change) **and
UI-settable** (`handle_set_*`). These are direct pass-throughs to Live —
no gate. Full list in `wire-protocol.md`; the toggle-shaped ones:

| Attr | Address |
|---|---|
| `metronome` | `/looping/v3/session/metronome` |
| `session_record` (Session overdub) | `/looping/v3/session/session_record` |
| `loop` | `/looping/v3/session/loop` |
| `is_playing` | `/looping/v3/session/is_playing` |
| `scale_mode` | `/looping/v3/session/scale_mode` |

Transport is also driveable by write-only commands (no observer):
`play_cmd`, `stop_cmd`, `continue_cmd` under `/looping/v3/session/`.

The **foot pedal tap** toggles `session_record` (overdub) directly when a
*playing* clip is highlighted. A *recording* one fires instead, which ends
the take and launches it as a loop — see `FootTriggerComponent` for the
full branch (a recording clip also reports `is_playing`, so the order of
those two checks is what makes the cycle work).

---

## The server-presence signal (the thing most gates read)

`ServerPresenceComponent` turns the bridge's
`/looping/v3/server/heartbeat [seq, epochMs, mode]` into runtime
predicates:

- `server_present()` — a heartbeat landed within `graceWindowMs`
  (default 6s). Presence-based, so a clean quit and a `kill -9` both just
  stop the beat and lapse the window — no goodbye event needed.
- `is_ipad_present()` — present **and** `mode == "ipad"`. The bridge
  stamps `mode` from `LOOPING_SERVER_MODE`, set by the npm scripts
  (`dev:bridge` → `dev`, `dev:bridge:ipad` → `ipad`).

Presence is also refreshed on every handshake accept, so set-load /
Live-restart recovery is instant rather than heartbeat-cadence-delayed.

See `wire-protocol.md` §2.12–2.14 for the wire details and
`interface/bridge/CLAUDE.md` for the bridge side.

## Pairing (`osc.webSocket.auth.pairing`, ADR-491)

Not a feature switch: like the auth gate it extends, it is **on unless
`false`**. On, `/api/ws-auth` and every `/api/*` route but the pairing flow
answer only the Mac itself (loopback or one of its own addresses — Vamp for
iPad over the cable included, through Vamp for Mac's relay) and devices
paired once; anything else gets the pairing screen. Off, every caller is
trusted, as before pairing. Read on each request (`$lib/server/pairing/
service.ts`), so a change to `constants.local.json` lands on the next one.
Paired devices are `config/.paired-devices.json`; Settings → Connection →
Devices forgets them.
