---
name: Ipe Repair Workshop
description: "A light service desk based on an industrial service manual."
colors:
  ice: "#eff1f0"
  sheet: "#fafbf9"
  recess: "#e4e8e5"
  hover: "#e8ece8"
  ink: "#212523"
  secondary: "#505a55"
  line: "#c5cac6"
  border-input: "#7a877e"
  border-btn: "#8e9891"
  orange: "#ff7944"
  orange-hover: "#ff8f62"
  status-open: "#85928e"
  status-progress: "#d65d29"
  status-done: "#39744d"
  focus: "#385e75"
  success: "#334e42"
  error: "#8c301b"
typography:
  display:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(44px, 5.3vw, 75px)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.055em"
  headline:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "clamp(23px, 2.2vw, 31px)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.055em"
  body:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Arial, Helvetica, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.3
  data:
    fontFamily: "Consolas, Courier New, monospace"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.3
rounded:
  square: "0px"
  field: "2px"
  button: "3px"
components:
  button-primary:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    padding: "9px 15px"
  button-primary-hover:
    backgroundColor: "{colors.orange-hover}"
    textColor: "{colors.ink}"
  button-secondary:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    padding: "9px 15px"
  text-field:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "10px 12px"
  order-row:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
  status-label:
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
  equipment-plate:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
---

# Design System: Ipe Repair Workshop

## Overview

**Creative North Star: "Industrial service manual"**

The service desk takes its visual language from printed equipment specification sheets. Order numbers, equipment names, status labels, and repair notes carry the hierarchy. The three diagonal bars and compact Ipe Repair Workshop wordmark identify the desk.

The interface is light, flat, and practical. Broad paper surfaces, fine rules, and tight heading tracking give records a clear structure. Line artwork supports the equipment detail. Order photos retain their own frame and label as evidence attached to a specific record.

**Key Characteristics:**

- Flat paper surfaces with fine separators and strong structural rules.
- A single service orange action and status labels with a colored left rule.
- Bold sans-serif headings, monospaced order data, and technical line artwork.

The service desk loads the following styles in order through [globals.css](apps/web/app/globals.css).

1. [Base styles](apps/web/app/styles/base.css) define tokens, typography, and the shared page structure.
2. [Service desk styles](apps/web/app/styles/service-desk.css) define screens and components.
3. [Media styles](apps/web/app/styles/media.css) define responsive and print rules.

The [Before snapshot](apps/web/app/before/before.module.css) and [PDF report](apps/api/app/report.py) have their own visual treatments.

## Colors

### Primary

Use `orange` for the primary action and `orange-hover` for its hover state. Keep `ink` for the label in both states.

**The Primary Action Rule.** Reserve the filled orange control for a single primary action on each screen or state.

### Neutral

Use `ice` as the page canvas, `sheet` for paper surfaces and fields, `recess` behind the workshop illustration, and `hover` to mark the row under the pointer. Use `ink` for primary text and structural rules, `secondary` for supporting text, and `line` for dividers. Use the input and button border tokens for their respective controls.

### Functional Colors

Use the gray, orange-brown, and green status tokens on the left rule of the Open, In progress, and Completed labels. The role indicator uses the gray rule for Reception and the orange-brown rule for Technician. Keep status and role names visible. Use the focus blue for keyboard outlines and the separate success and error colors for feedback and validation.

## Typography

Arial with Helvetica and a sans-serif fallback carries web headings, prose, labels, and controls. Consolas with Courier New and a monospace fallback distinguishes order numbers, list timestamps, and pagination counts.

The main heading uses a fluid size on desktop with a heavy weight and tight tracking. At the main mobile breakpoint, detail titles use 44 px and entry, list, and intake titles use 40 px. Section headings follow the same weight and tracking at a smaller fluid size. Keep form labels at the control scale and muted captions at the metadata scale. Use tabular numerals for grouped data where the stylesheet applies them.

## Layout

- Keep the shared header, content, and footer within a centered 1,200 px maximum width, with side gutters of at least 40 px on wide screens and 16 px gutters at 740 px and below. The header can wrap at 960 px.
- Pair order summary and workshop illustration on wide screens and stack them at the main mobile breakpoint. The metadata strip goes from four columns to a two-by-two grid. Role selection, intake, and report columns also stack.
- Use a five-column ledger on desktop. At mobile widths, the customer and complaint lead, equipment and status sit below, and the update time has its own left-aligned line.
- Use intentional spacing for controls, record rows, and larger panels. The stylesheet uses component-specific spacing, including 12 px mobile row padding and 24 px desktop intake padding. Preserve wrapping for long equipment names, customer reports, and work notes.

## Elevation & Depth

Keep the service desk flat. The page canvas, paper surfaces, and inset illustration area establish depth through tone. Use a fine rule for adjacent cells and list rows (1 px) and an ink rule to anchor major plates (2 px). Hover feedback changes the row fill or underlines the action.

## Shapes

Use square plates, rows, and filters. The field and button corners use their small role-specific radii. A status label is plain text with a colored left rule (3 px). Use the existing three-bar wordmark and line drawing in their established roles.

## Components

### Actions and fields

- **Primary button.** Solid orange with ink text. Use the lighter orange hover fill and underline. Buttons have a 44 px base minimum height.
- **Secondary button.** Transparent fill and a neutral outline. Lightly styled utility actions, including the role switch and photo picker, read as links.
- **Fields.** Use paper fill and a fine input border. Keep the label outside the field and use `secondary` for placeholders at full opacity. Invalid fields use the error border and a message below the field.
- **Keyboard focus.** Use the visible blue outline (3 px) with a 3 px offset. The photo picker shows the same treatment when its input receives focus. Focus the destination heading after role entry and the updated section heading after starting or completing an order.

### Navigation and status

The header pairs the wordmark with plain-text navigation and the active role. An underline and heavier text mark the current link. Status filters use an ink underline (3 px) for the selected button. Keep spoken and visible labels aligned with the task.

### Equipment plate and photos

Use the technical plate for the order number, status, equipment name, and customer report. Place the workbench line drawing on the inset tone with its caption. The PNG uses multiply blending on that surface. Frame the attached service photo separately with a paper backing and a fine border. Reserve a 200 px high preview up to 480 px wide in the order detail and HTML report. Scale larger photos down proportionally and display smaller photos at their original size.

### Order recovery

Use a paper surface with an ink top rule for draft comparison and missing orders. Include the order number in the heading. Label each field in the comparison and distinguish the draft from the latest record. Give a missing order a primary action back to the list. Offer a retry when loading fails temporarily.

### Before snapshot and reports

- The browser-only snapshot keeps the established beige canvas (`#f5f5ed`), dark green masthead (`#17392e`), warm notice strip (`#fff8e6`), system type, and rounded white record card (16 px). These styles belong to the comparison route and the standalone snapshot. When browser storage is unavailable, the notice and save feedback explain that changes last only in the current tab.
- Keep the HTML report available alongside the PDF download. Use headings, labeled fields, and alternative text for the attached photo.
- Browser print uses a white canvas and a plain record flow. When an order has a photo, its print frame is 240 px high.
- The A4 PDF uses Vera and Vera Bold, a graphite masthead (`#242927`) with a warm orange wordmark (`#ff8a55`), and a ruled footer. Keep the photo proportional and group its label, frame, and caption on the same page. Use document tags for reading order, headings, and the photo figure with its alternative text.

## Do's and Don'ts

- **Do** pair colored status rules with explicit status text.
- **Do** reserve orange fills for the primary action and pair them with ink text.
- **Do** use flat paper surfaces, fine dividers, and strong rules to establish hierarchy.
- **Do** keep the Before snapshot recognizable in its own palette and shape language.

## Decisions Pending Review

These differences are observations for review. The design tokens above capture the established portions of the system.

| Area | Current behavior | Decision needed |
| --- | --- | --- |
| Panel spacing | The role plate uses `clamp(20px, 2.6vw, 34px)` while the equipment summary uses `clamp(20px, 2.3vw, 32px)`. Intake and access panels use 24 px on desktop and 16 px on mobile. | Keep panel-specific spacing or align related panels to a shared rhythm. |
| Detail timestamps | List timestamps and the update line use monospace. The Opened and Service started values in the metadata strip use bold body type. | Extend the data face to these dates or keep the metadata strip in body type. |
| Mobile brand link | The authenticated mobile header reduces the brand link minimum height from 44 px to 34 px. | Apply the shared 44 px target here or approve a compact header exception. |
| Entry copy | The opening text names PostgreSQL sync, optimistic version checks, and the session cookie. The approved product context calls for plain operational language at the entry point. | Confirm the copy change and where the technical detail belongs. |
