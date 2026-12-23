# ADR-580: The Sidebar Is Set Up in Settings

## Status
**Accepted** (2026-12-22). Supersedes the + and the setup beside the sidebar in
[ADR-579](579-the-sidebar-is-a-list-the-player-sets-up.md); its list, its
buttons and how they are saved stand. Interface only; no Live restart.
Recent has moved into the browser's bar
([ADR-584](584-recent-is-in-the-browser.md)).

## Context
ADR-579 ended the sidebar with a **+** that opened its setup in the main area,
with the sidebar itself as the thing being set up. Ben, on seeing it: take the
+ away, and have the page that adds, removes, sets and reorders the buttons in
Settings. The + stood among the buttons that are played, for something done
rarely, and it was also the only way to edit or move a button, which a + does
not say.

## Decision
- **The playing sidebar holds Record, Recent and the player's buttons**, and
  nothing that sets them up.
- **Settings → Sidebar** (under Browse) is the setup: the buttons as a list in
  their order, **Add button** under it, and beside it the page of the button
  chosen. A tap on a row shows its page, a drag moves it, and the arrow keys
  move a focused one. A narrow window shows the list or the page, with a way
  back. The pages are ADR-579's.
- **A patch is still picked in the browser**, the one place its folders are
  drawn. "Choose a patch…" closes Settings, opens the browser on the button's
  folder, and the tile tapped, or the X, comes back to the button's page. The
  sidebar's other buttons do nothing meanwhile. A take on the selected track
  closes the browser as ever, and then Settings stays closed.
- **The first run's checklist** sends the player to the section, a tab away,
  and stays for the whole visit.
- `#settings/sidebar` opens it, and so do the old `#settings/places` and
  `#settings/library`.

## Consequences
- Setting up a button takes the gear first. Holding a tile in the browser
  still makes it the open button's patch without it (ADR-577).
- The list in Settings is a copy of the sidebar, not the sidebar: the change
  shows on the real one behind the page.

## Tags
`browser`, `settings`, `onboarding`, `workflow`
