# ADR-579: The Sidebar Is a List the Player Sets Up, Beside Itself

## Status
**Accepted** (2026-12-22). Supersedes the Settings halves of
[ADR-577](577-a-tap-on-a-place-loads-its-default-and-opens-it.md) and
[ADR-578](578-guitar-bass-and-mic-in-the-sidebar.md), the Library section of
[ADR-534](534-settings-laid-out-by-task.md), and the ticks and rail order of
[ADR-493](493-live-categories-on-the-browser-rail.md). Interface only; no Live
restart. The + and the setup beside the sidebar are superseded by
[ADR-580](580-the-sidebar-is-set-up-in-settings.md): the sidebar is set up in Settings.
Recent has moved into the browser's bar
([ADR-584](584-recent-is-in-the-browser.md)).

## Context
A sidebar button was set up in four places. Whether it existed was a checkbox in
Settings → Library, among every Place, Pack and category Live has. Its order was
Live's own sidebar order, changed in Live. Its patch was in a second list on the
same page, and Guitar, Bass and Mic were three fixed buttons with their inputs in
a third. None of them showed the sidebar being changed, a Place could have one
button and one patch, and an audio button could be neither added nor removed. A
new user got their User Library and every Pack, and no patch on any of it.

Ben asked for the setup to start from Record, Recent and one button, each button
to be edited or rearranged, and a + to add another, "a folder or audio track or
whatever". It was settled on an interactive prototype first; dragging instead of
Move up and Move down buttons is his change to it.

## Decision
- **The sidebar is one ordered list of buttons**, each a **folder** or an **audio
  track**. Record and Recent stand fixed above it and a **+** ends it.
- **The + opens setup in the main area, with the sidebar itself still there** and
  now the thing being set up: a tap on a button shows its page, a drag moves it,
  and the red X goes back to playing. Dragging works only here. Playing, a button
  answers at touch-down, which leaves no room for a drag to begin.
- **A folder button** has a name, a color, the folder (whole, or opening in a
  folder inside it) and the patch a tap loads, or none. The same folder can have
  several buttons. **An audio button** has a name, a color, an input (Live's
  default, or one Live offers) and one effect or none. What a tap does is
  unchanged from ADR-577 and ADR-578; a folder button with no patch just opens.
- **The patch is picked in the browser**: "Choose a patch…" opens it on the
  button's folder, and the next patch tapped is saved instead of loaded. Holding
  a tile while playing still sets it for the open button (ADR-577).
- **Changes are saved as they are made.** There is no Save. Remove offers Undo,
  and never touches the folder in Live.
- **The list is the Mac's** (`logs/sidebar.json`, `/api/sidebar`), so every device
  has the same sidebar and hears about a change at once. Exactly the folders its
  buttons show are cataloged.
- **A button never goes by itself.** One whose folder is not on this Mac, or not
  read yet, is dimmed and says so when tapped.
- **A new user starts with one button**, Live's own Sounds, with a patch that
  plays. **A Mac that had ticks keeps its sidebar**: the ticked folders in the
  order they had, their patches, then Guitar, Bass and Mic with their inputs.
  Nothing is written until the first change; `logs/places.json` is only read.
- **A color is a label.** A track is still colored by its instrument (ADR-545).
- **Settings → Library is gone.** `#settings/places` and `#settings/library` open
  the sidebar's setup, and the first run's checklist has a step that does.

## Consequences
- A folder in Live's Places is no longer a button by a tick, and a change to
  Live's sidebar order no longer moves one.
- The User Library and the Packs are one tap from a new user's sidebar rather
  than already in it.
- On a sidebar too long for its screen (a phone), a swipe scrolls it, so there a
  button is dragged by its grip.
- A version before this one cannot read a sidebar saved by this one. Going back
  after a change shows the ticks as they were, with no patches and no inputs.

## Tags
`browser`, `gestures`, `presets`, `settings`, `onboarding`, `workflow`
