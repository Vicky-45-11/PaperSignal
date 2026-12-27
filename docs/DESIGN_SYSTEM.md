# Design system

Two themes from one set of tokens (`apps/web/app/globals.css`):

| Token | Digital Scholar (light) | Signal Observatory (dark) |
|---|---|---|
| `--bg` | `#F4F1E8` parchment | `#101512` |
| `--ink` / text | `#141916` | `#EAE6DA` |
| `--accent` | `#244D3D` evergreen | `#77A68B` |
| `--gold` | warm brass for emphasis | brightened brass |
| `--line`, `--line-strong` | hairlines | hairlines |

No purple gradients, glassmorphism or decorative charts. Paper grain is a 3–5% noise overlay.

## Type
- **Instrument Serif** for display and headings (`.display`, `font-serif`)
- **Geist** for interface and body text
- **IBM Plex Mono** for numbers, labels and kickers (`.kicker`, `.num`)

All three are self-hosted through `next/font`.

## Motif
The **Signal Line**: a flat baseline that resolves into a waveform, used for the logo stroke, loading state, section progress and the sign-in panel (`packages/ui`).

## Charts
Categorical palette validated for colour-vision deficiency, lightness band and contrast against each theme's surface:
- Light: `#1f8058 #b8862b #3f6fa8 #b5523f #7d5a9e` on `#faf8f2` — pass
- Dark: `#46b07f #c4932e #5f97e0 #e2735f #b07fd8` on `#19211c` — pass

Colours follow the syllabus unit (fixed order, never cycled). Magnitude uses a single-hue ramp `--heat-0…4`. Every chart has a table view and hover or focus details. Text never takes the series colour.

## Components
Hand-built on Radix primitives in `components/ui`: Button, LinkButton, Field, Input, Select, Textarea, Tabs, Dialog, Tooltip, Badge, Notice, Empty, Skeleton, Meter, ScoreBar, PageHeader, Section, Panel. Visualisation components in `components/viz`.

## Motion and accessibility
- Intro sequence plays once per session, is skippable (button or Esc) and never plays with reduced motion.
- Users can force reduced motion in Settings.
- Skip link, landmarks, visible focus rings, keyboard shortcuts with a help sheet, `aria` labels on interactive charts, data tables for every visualisation, no horizontal overflow at 320 px (checked by E2E).
