# Adion Browse - New Minimal UI/UX Design Spec

## 1. Design Principles

- Minimal chrome. Maximize content area.
- Ghost blue (#a0d8ff) and ghost aqua (#5fd9d0) accents only.
- Dark base: #0a0d11 / #131619 / #1a1d24.
- Soft glows, 2px borders on focus, 0.15s transitions.
- No orange legacy colors.

## 2. Layout Architecture

- Left vertical tab rail (52px) instead of top tab strip.
- Top bar: nav controls (back/forward/reload/home) + centered omnibox pill + right actions.
- Content area fills remaining space.
- Right collapsible AI side panel (340px), toggled by "Ask Adion".
- Status bar at bottom (22px).

## 3. Key Screens

### Browser (default)
- Vertical tabs on left with favicons.
- Omnibox centered, pill-shaped, ghost aqua focus glow.
- Shields badge on shield icon.
- Ask Adion gradient button.

### New Tab
- Large gradient clock + date.
- Centered search pill.
- 6-column speed dial grid.
- Compact privacy stats row.

### Settings
- Left nav (General, Privacy, Appearance, AI Models, Extensions, Advanced).
- Cards with toggle rows.
- Ghost blue/aqua switches.

### AI Side Panel
- Orb + title + subtitle.
- Message list.
- Input dock with send button.

## 4. Spacing & Sizing

- Top bar height: 44px.
- Tab rail width: 52px.
- Side panel width: 340px.
- Status bar height: 22px.
- Border radius: 10px cards, 6px buttons, 16-22px pills.
- Gap: 4-12px.

## 5. Color Tokens

See COLOR_PALETTE.md. Primary: --ghost-blue #a0d8ff, --ghost-aqua #5fd9d0.
Backgrounds: --bg #0a0d11, --bg-2 #131619, --bg-3 #1a1d24.
Text: --text #f0f4f8, --text-2 #b8c5d6, --muted #7a8699.

## 6. Interactions

- Hover: rgba(160,216,255,0.08) bg, ghost aqua text, inset glow.
- Focus: 2px ghost aqua outline/box-shadow.
- Active tab: left accent bar (gradient).
- Transitions: 0.15s ease.

## 7. Prototype

Open design/prototype.html in a browser to preview all three screens. Use the demo bar to switch views.

## 8. Next Steps

- Apply layout to src/renderer/index.html and src/newtab/newtab.html.
- Migrate styles to new minimal classes.
- Keep functionality (shields, history, bookmarks, AI panel) intact.