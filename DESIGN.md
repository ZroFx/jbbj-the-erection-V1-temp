# Design Brief

## Direction
Nocturne Ascension, now funky and meme-inspired — a vertical climb through near-black fog measured by a single white hairline, with neon lime used sparingly and a playful sticker-style hero title.

## Tone
Luxury cinematic minimalism: opening-credits restraint, vast negative space, one warm star accent against cold silver.

## Differentiation
The whole site is one instrument — a hairline market-cap ruler ($0–$10M) piercing drifting fog, where completed challenges ignite as glowing stars.

## Color Palette (dark-only; `:root` and `.dark` identical)
| Token      | OKLCH         | Role                                              |
| ---------- | ------------- | ------------------------------------------------- |
| background | 0.14 0 0      | near-black #090909                                |
| foreground | 1 0 0         | white text and ruler line                         |
| card / popover / secondary | 0.196 0 0 | charcoal #151515 surfaces            |
| primary / accent / ring / --star | 0.928 0.23 124 | neon lime #C8FF00 — highlights, active states, key buttons, key figures only; text on lime is near-black |
| muted      | 0.23 0 0      | quiet surfaces; muted-fg 0.68 neutral gray        |

## Typography
- Display: Baloo 2 ExtraBold (800), upright — hero, page/section titles, challenge card titles; Body: General Sans; Mono: Geist Mono — nav, MC values, countdowns, small UI
- Homepage hero title only: bubble-sticker lettering (`.hero-sticker` / `.hero-letter`) — per-letter spans (aria-hidden, full text on aria-label), white + lime letters, thick near-black outline, small deterministic tilt/lift, overlapping tracking, offset drop shadow
- Scale: hero `text-[clamp(2.5rem,11.5vw,5rem)] md:text-[clamp(4rem,8.5vw,8rem)]`; page title `text-cine-title text-5xl md:text-7xl`

## Elevation & Depth
Depth from parallax layers and fog, not shadows; panels `glass-panel shadow-elevated`; glow only on stars, line, completed/finished pills, badges, avatar-ring.

## Structural Zones
| Zone            | Background                         | Border           | Notes                                              |
| --------------- | ---------------------------------- | ---------------- | -------------------------------------------------- |
| Header / Nav    | transparent fixed, fade from bg    | none             | label-cine links /60; right: bell + sign-in        |
| Layer 1 / 2 / 3 | bg-ascension+vignette / line / fog | 1px bg-line      | unchanged homepage engine                           |
| Sub-pages       | bg-ascension top → bg + bg-vignette | —               | max-w-6xl, 2-col lg (content 7 / side panel 5)      |
| Footer          | bg-background/80                   | border-t         | tiny label-cine copyright                           |

## Spacing & Rhythm
Extreme vertical air; sub-page pt-32; sections gap-16; panel p-6 md:p-8; dividers `hairline-divider`.

## Component Patterns
- Buttons: rounded-sm, 1px border foreground/30, label-cine; primary = bg-primary text-primary-foreground; hover 600ms
- Badges: rounded-full hairline label-cine 10px; DEMO = `label-demo` next to every demo value
- Existing utilities (unchanged): `glass-field`, `status-pill` + tones, `cluster-badge`, `avatar-ring(-quiet)`, `share-btn`, `timeline-rail/node`, `load-figure(-star)`
- Profiles, challenges, homepage: see code — do not restyle

## Notifications and Admin Settings
- Notifications: header bell ghost icon button 40px, `relative` + `notif-badge` (gold, mono count, hidden at 0, 9+ cap); rows `notif-row` (+ `notif-row-unread` gold dot), body text-sm + mono time; "Mark all read" label-cine
- Admin token settings: glass-panel form with glass-field inputs (symbol, canister id text); status chips `chip-unverified` "UNVERIFIED" and `chip-settlement-off` "REAL SETTLEMENT OFF" always visible top-right
- Demo labels: `label-demo` for demo data, `label-simulated` (dashed gold pill) for simulated amounts

## Motion
- Entrance `animate-fade-up` staggered 150ms; all off under prefers-reduced-motion

## Constraints
- Dark-only; homepage, scroll engine, profiles, challenges and existing tokens unchanged
- No imagery of the background video subject; never invent ledger addresses — all funds labeled DEMO/SIMULATED
- Accent lime only for stars, active, completed/finished, DEMO, key buttons; glows and decorative gradients minimized; all lines 1px; no gradients on buttons; radius 2px except pills

## Signature Detail
A single 1px white ruler of light through translucent fog.

## Racing mode (additive; Fleshy Bubblegum, Poppins UI, Baloo 2 numerals/headings)
Tokens `--race-*` (raw OKLCH triples, canvas-readable) and classes `.race-*` in index.css. Tagline: "Race to the top. Don't come second."
| Element | Class | Treatment |
| --- | --- | --- |
| Player | `.race-player` (+`-boost`, `-trail`) | hot pink #F72578 pulsing ring + halo, cream hairline; ambient swimmers get `.race-ambient` (50% opacity) |
| WBC obstacle | `.race-obstacle-wbc` | opaque cream spiky star, burgundy nucleus, slow spin; hard edge = hazard |
| Jelly obstacle | `.race-obstacle-jelly` + `.race-jelly-bubble` | translucent flesh-pink glossy bubbles, drifting; soft edge |
| Bone barrier | `.race-obstacle-bone` | bone-white striped bar, knuckle ends, burgundy outline; size via `--race-bar-w/-h` |
| Track | `.race-track`, `.race-tick(-major)`, `.race-tick-label` | soft-pink edge rails, hairline ticks every 48px, 2px major ticks + Poppins labels |
| Finish | `.race-finish-line`, `.race-finish-glow` | cream/ink checker band, hot pink rails and glow |
| HUD | `.race-hud` > `.race-hud-stat/-label/-value`, `.race-progress(-fill)`, `.race-boost(-fill/-ready/-active)` | one dark glass pill: time, progress bar, boost bar (gold only for boost) |
| Countdown | `.race-countdown-numeral` (+`-go`) | Baloo 2 ExtraBold, cream, burgundy stroke, pink drop shadow; 1s pop per numeral |
| Collision | `.race-hit-flash`, `.race-hit-wobble`, `.race-hit-blink` | brief coral inner vignette, 0.5s racer wobble, 0.9s blink |
| Finish panel | `.race-finish-panel`, `-title`, `-time`, `-stat`, `-best` | plum glass card, pink top glow, Baloo 2 time, gold PB chip |
| RACE NOW | `.race-btn` (+`-ghost` for retry/back) | hot pink pill, Poppins 700 uppercase, burgundy underside, breathing glow, hover 1.06 |
- Readability: obstacles are brighter/more opaque than ambient layer; only the player carries a hot pink halo; gold reserved for boost and personal best
- Reduced motion removes spin, drift, pulse and wobble; flash and state changes stay visible
