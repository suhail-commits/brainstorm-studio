# Floating chat workspace

Agreed direction: 2026-11-02. The graph fills the workspace background, with
a white chat card floating above it on the right. Keep the existing map cards,
their controls and the black-and-white theme.

## Plan

- [x] Replace the side-by-side grid with a full-width graph and an overlapping
  chat card, below the shared navigation.
- [x] Style the card with a 1px black border, 24px corners, white background
  and soft shadow, above the very light gray workspace background.
- [x] Position it 12px below the navigation area and 24px from the right/bottom.
  Default width is 40%, bounded to 340–650px and leaving 400px of visible map.
- [x] Keep the input at the card's bottom and scroll messages inside it. Clip
  the contents at the rounded corners. Anchor New messages above the composer
  so it follows input growth and research/context actions.
- [x] Retain resizing on the card's left edge, with a handle on hover/focus,
  keyboard arrows, measured width announcements and pointer cancellation.
- [x] Measure the actual card width for map occlusion. Initial placement, Fit
  and zoom focus use the uncovered space; manual panning is preserved on resize.
- [x] Keep report content, notices and map controls clear of the card. Reports
  stay beside the conversation; the graph can pan underneath the opaque card.
- [x] Retain full-screen chat at widths of 900px or below, without the floating
  border/shadow. Keep existing reduced-motion behavior.

Keep resizing, drag/pan/zoom, editing, saved conversations,
research versions, Stop and report links working. Keep existing mobile fallback
and reduced-motion support. Landing page and database setup are outside this change.
The internal IdeaBoard interface adds optional `rightInset`; public APIs and
database types are unchanged.

## Verification

- Web TypeScript check passed.
- Existing idea-map tests passed (3 tests), plus 7 new geometry checks covering
  card width limits, map bounds at minimum/default/maximum widths, a small desktop,
  recentering after resize and unobstructed/empty canvas behavior.
- Local `/workspace` returned HTTP 200 and served the updated stylesheet.
  Checked the floating card border/radius/shadow, full-width canvas, removed
  grid, report inset, resize accessibility attributes, mobile fallback and input.
- Browser controls were unavailable. Visual appearance, long conversations,
  expanded input, mouse/keyboard resizing and mobile scrolling still need an
  in-browser review. No claim of visual interaction verification.
