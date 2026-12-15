---
name: Wasli
description: The center's dismissal desk. One rail, one field, one lime action.
colors:
  register-blue: "#1742d5"
  signal-lime: "#b7ff00"
  ink-navy: "#11152f"
  paper-field: "#f6f7fc"
  white: "#ffffff"
  line: "#e4e7f2"
  muted: "#777f98"
  danger: "#b4233c"
  warn: "#9a5b00"
  success: "#1f8a4c"
  control-border: "#d5dbe8"
  placeholder: "#98a0b3"
typography:
  display:
    fontFamily: "Nunito, IBM Plex Sans Arabic, sans-serif"
    fontSize: "clamp(2rem, 3vw, 2.8rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.045em"
  headline:
    fontFamily: "Inter, IBM Plex Sans Arabic, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Nunito, IBM Plex Sans Arabic, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 750
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Inter, IBM Plex Sans Arabic, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Inter, IBM Plex Sans Arabic, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 750
    lineHeight: 1.3
    letterSpacing: "0.04em"
rounded:
  sm: "10px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  pill: "999px"
spacing:
  nav: "4px"
  tight: "8px"
  stack: "12px"
  control: "14px"
  section: "18px"
  page: "28px"
components:
  button-primary:
    backgroundColor: "{colors.signal-lime}"
    textColor: "{colors.ink-navy}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.signal-lime}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.md}"
    height: "40px"
  button-ghost:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "40px"
  button-quiet-danger:
    backgroundColor: "{colors.white}"
    textColor: "{colors.danger}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "40px"
  icon-button:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.md}"
    size: "40px"
  text-field:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "48px"
  nav-item-active:
    backgroundColor: "{colors.signal-lime}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  badge-ready:
    backgroundColor: "{colors.signal-lime}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "26px"
  dialog:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.xl}"
    width: "min(520px, 100%)"
---

# Design System: Wasli

## Overview

**Creative North Star: "The Dismissal Desk"**

The Dismissal Desk is the center's working surface: one blue rail for the day's places, a pale field for the records, and a lime mark for the action that matters now. The administrator should see the exit queue and the directory as parts of the same desk, not as two products.

French reads in Inter and Nunito. Arabic reads in IBM Plex Sans Arabic and takes the first place in the stack when the page is right to left. The public homepage and the sign-in screens are cousins of this palette. The lilac tokens on the document root do not enter the desk.

**Key Characteristics:**

- A Register Blue rail, a Paper Field, and white sheets
- Signal Lime only for the primary action, the active place in the rail, and the ready state
- Flat work, with lift reserved for dialogs, menus, and toasts
- Hairline rules instead of nested cards
- French left to right, Arabic right to left

## Colors

A cool ink desk: blue for place, lime for the action, navy for the words.

### Primary

- **Register Blue** (#1742d5): The rail, links, the focus ring, and anything that means "you are in this part of the center." Sign-in and the public homepage use a near cousin (#103fd5). The dashboard value is the one to reuse.
- **Signal Lime** (#b7ff00): The primary button, the active item in the rail, the wordmark tile, and the ready badge. Text on lime is Ink Navy.

### Neutral

- **Ink Navy** (#11152f): Text, the modal scrim's pigment, and the rare navy panel. Shadows are this color at low opacity, not pure black.
- **Paper Field** (#f6f7fc): The page behind the sheets.
- **White** (#ffffff): Sheets, dialogs, fields, and the top bar.
- **Line** (#e4e7f2): Hairlines on sheets, tables, dialog headers, and footers.
- **Muted** (#777f98): Secondary labels, empty states, and table headers.
- **Control Border** (#d5dbe8): The border of fields and search. Placeholder text is #98a0b3.

### Status

- **Danger** (#b4233c): Errors, cancelled and rejected badges, and a quiet destructive action. The badge wash is #fdecef.
- **Warn** (#9a5b00): Invited, pending, scheduled, and delayed. The badge wash is #fff4df.
- **Success** (#1f8a4c): Active, completed, and handed over. The badge wash is #e7f6ee. Preparing and in-progress use a blue wash (#e7edff) with Register Blue text, not a new hue.

### Named Rules

**The Signal Lime Rule.** Lime marks the one action or the ready state. It is not a page background, a sheet, or a large decoration.

## Typography

**Display:** Nunito, with IBM Plex Sans Arabic behind it. Page titles only. Nunito is loaded at 600, 700, and 800; the desk also sets 750, which the browser resolves against those cuts.

**Body:** Inter for French and other Latin UI text. Reading copy sits at 1rem with a 1.5 line-height. Fields use 0.95rem.

**Arabic:** IBM Plex Sans Arabic (400, 600, 700) leads the stack whenever the interface is right to left, including dialogs and toasts. Caveat is loaded for the public homepage's script note and does not appear on the desk.

### Hierarchy

- **Display** (Nunito 800, clamp(2rem, 3vw, 2.8rem), line-height 0.98, tracking -0.045em): The page title.
- **Headline** (Inter 700, 1.15rem, tracking -0.03em): A sheet or panel title.
- **Title** (Nunito 750, 1.05rem, tracking -0.03em): The center name in the top bar, and the wordmark in the rail at 1.2rem / 800.
- **Body** (Inter 400, 1rem, line-height 1.5): Notes, dialog copy, and form values.
- **Label** (Inter 750, 0.75rem, tracking 0.04em): Table headers and the small uppercase kicker above a page title. Kickers are Register Blue. Table headers are Muted.

### Named Rules

**The Two Scripts Rule.** French keeps Inter for text and Nunito for titles. Arabic puts IBM Plex Sans Arabic first. Do not set a Latin face that fights the Arabic line.

## Layout

The desk is a two-column frame: a 272px rail and a fluid workspace. The workspace content is padded 28px and stacks in an 18px rhythm. Inside a sheet, 12px and 16px do the local work. Controls share one height (48px), one horizontal padding (14px), and one radius (12px).

At 1100px the rail keeps its place and drops to an 84px icon rail. At 767px the rail leaves the grid and becomes a drawer from the start edge, with a scrim (Ink Navy at 40%). Dialogs keep 24px of viewport margin and shrink to the available width. At 640px, dense dialog content uses 16px of inline padding.

Tables align text to the start edge and the actions column to the end edge. Search is capped near 320px. A page lede measures about 38rem.

## Elevation & Depth

The work surface is flat. Sheets sit on Paper Field with a hairline. A resting sheet or stat may carry only the existing whisper. Dialogs, menus, and toasts are the things that lift.

### Shadow Vocabulary

- **Whisper** (`0 10px 24px rgba(17, 21, 47, 0.04)`): Resting sheets and stats. This is the ceiling for anything that stays on the page.
- **Menu** (`0 16px 40px rgba(17, 21, 47, 0.12)`): Popovers.
- **Dialog** (`0 24px 60px rgba(17, 21, 47, 0.18)`): Modal sheets, over a scrim of Ink Navy at 46%.
- **Toast** (`0 12px 32px rgba(17, 21, 47, 0.12), 0 1px 2px rgba(17, 21, 47, 0.06)`): Notices pinned to the end edge, above the safe area.
- **Focus ring** (`0 0 0 3px rgba(23, 66, 213, 0.16)`): Fields and search. Buttons that define focus use a 2px Register Blue outline, offset 2px.

### Named Rules

**The One Desk Rule.** If it stays on the page, it does not lift past the whisper. If it floats over the page, it may use the menu, dialog, or toast shadow, and only one of them.

## Shapes

Controls, navigation items, and buttons share a 12px radius. The rail's wordmark tile is 10px. Identity chips and popovers are 16px. Sheets, directory panels, and dialogs are 20px. Status badges and meter tracks are pills. The rail is a hard vertical band, not a floating card.

Borders are 1px. The field border is Control Border; the sheet border is Line. Dividers inside a dialog are the same Line, used once between header, body, and footer.

## Components

### Buttons

The primary action is a lime pill-rectangle with Ink Navy type. Ghost and soft actions are white with a Line border. A quiet destructive action is white type in Danger with a pale rose border (#f0c3cc), not a filled red block.

- **Shape:** 12px radius, 40px minimum height, 14px inline padding. Icon buttons are 40px squares. Dialog close is 36px.
- **Color:** Primary is Signal Lime on Ink Navy. Ghost is white on Ink Navy. Quiet danger is white on Danger.
- **States:** Hover lifts the control 1px. Disabled drops to 55% opacity and uses a wait cursor. Focus, where specified, is a 2px Register Blue outline offset 2px.

### Navigation

The rail is Register Blue with a faint 56px grid. Items are 44px tall, 12px radius, white at 88%. Hover is white at 16%. The active item is Signal Lime with Ink Navy text and icon. At 1100px, labels hide and the rail becomes icons. At 767px it is a drawer.

### Status badges

A 26px pill, 10px of inline padding, 0.78rem at weight 800. Ready is Signal Lime. Preparing is the blue wash. Active and completed are the green wash with Success text. Pending and invited are the amber wash with Warn text. Cancelled and inactive stay in the danger wash or a grey wash (#eef1f6 / #5c6578). The badge is a status, not a decoration on ordinary labels.

### Fields

48px tall, 12px radius, 14px padding, white, Control Border, Ink Navy text. Hover darkens the border to #c3cbe0. Focus replaces the border with Register Blue and the 3px ring. An invalid field uses #e4b3bc and a danger ring at 10% opacity. Disabled fields fall back to Paper Field and Muted text. Errors are 0.78rem Danger under the field. Required labels show a Danger asterisk.

### Sheets and tables

A white sheet, 20px radius, Line border, whisper shadow. Header cells are Muted, 0.75rem, tracked out, on #f7f8fc. Body cells pad 14px by 16px. Row hover is #f8f9ff. The actions column sits on the end edge. Empty and loading copy is Muted, padded about 22px by 18px.

### Dialogs

Centered on the scrim. Default width is min(520px, 100%); a wide dialog is min(720px, 100%). Radius 20px. Header and footer are separated by Line. The footer rests on #fbfcfe and aligns actions to the end. The body scrolls; the header and footer stay put. The parent-details sheet is wider, min(740px, 100%), and uses the same header, body, and footer structure.

### Toasts

A white notice at the end edge, 14px radius, with a 3px start border in the status color and the toast shadow. Success leans on a lime-olive edge (#8fbf00). Motion is 240ms in and 180ms out, and it is removed when the user prefers reduced motion.

## Do's and Don'ts

### Do:

- **Do** paint the rail, links, and focus with Register Blue (#1742d5).
- **Do** use Signal Lime (#b7ff00) for the primary button, the active navigation item, and the ready badge, with Ink Navy text.
- **Do** keep resting sheets on white with a 1px line (#e4e7f2) over Paper Field (#f6f7fc).
- **Do** lead with IBM Plex Sans Arabic when the interface is Arabic.
- **Do** give a floating dialog, menu, or toast a real shadow, and leave the page itself flat.

### Don't:

- **Don't** bring the lilac root palette (#7654d8, #f5f0ff) into the dashboard.
- **Don't** use Caveat in the dashboard. It belongs to the public homepage only.
- **Don't** fill a page or a sheet with Signal Lime.
- **Don't** add a second shadow to a resting sheet. The existing whisper (0 10px 24px rgba(17, 21, 47, 0.04)) is the ceiling.
- **Don't** invent a new radius. Controls are 12px, sheets and dialogs are 20px, status marks are pills.
