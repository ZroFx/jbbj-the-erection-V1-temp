# Project Guidance

## User Preferences

- Premium, cinematic, funky-playful look with Fleshy Bubblegum palette: Primary Pink #FF73A0, Hot Pink #F72578, Soft Flesh Pink #FFB3C7, Cream White #FFF4F0, Burgundy #421625, Dark Plum #1B0D15, Near Black #100B0E; predominantly dark backgrounds, cream text, vibrant pink accents
- Typography: Poppins for navigation, buttons, UI and body text; Baloo 2 ExtraBold for playful headings; no nav underlines, pink hover/active with 1.08x scale
- Homepage title is the supplied logo PNG (public/assets/images/jbbj-logo.png) with no glow, shadow or background; no standalone HOW HARD R U? slogan on the landing hero
- Make only necessary, targeted changes; reuse existing components, authentication, storage and backend; never auto-delete existing content
- Debug window visual settings are saved in localStorage; approved defaults were supplied by the user and old saved values must not override them
- Final reports to the user should be grouped Completed / Partially completed / Skipped / Needs manual testing and claim only what was actually tested
- Reuse existing code, components and stored content; make only necessary, targeted changes
- If an item needs extensive architectural change, preserve working functionality and report what remains
- Landing page no longer shows the Race to the top tagline or the permanent controls hint
- Aquarium background is a single static cover-fit image with no tiling, mirroring or vignette; only swimmers, timeline and environment layers have parallax
- Racer is the exact existing MID-layer swimmer in its original white with a subtle white glow; ambient swimmers have no glow
- Profile is a top-right avatar icon, not a main tab; profile and chat may keep their spatial opening effects
- Three main tabs MISSION | JBBJ | ERECTION over one static shared aquarium with a top-right profile icon and a persistent HUD
- Keep the Fleshy Bubblegum palette, Poppins nav, no nav underlines, 1.08x hover scale
- Limited credits: prioritize implementation; only essential build and type checks; no browser automation, screenshots or exhaustive reviews
- Reuse existing components; no unnecessary rewrites; defer risky items rather than break working functionality
- Priority order: P0 aquarium, camera, motion blur removal, tab positioning; P1 parallax, MISSION layout, glowing market-cap line, CREATE visibility, HUD; P2 challenges index, boost meter, lower JBBJ information
- Final response briefly lists implemented changes, deferred items and known issues; no lengthy testing report
- Preserve all existing challenges, users, media, backend data, branding and animations; never delete stored content.
- Keep the current JBBJ landing-page scroll-down animation and the current tab transition speed, easing and apparent travel distance unchanged.
- CREATE must appear only in the ERECTION timeline, never on MISSION, JBBJ or PROFILE.
- Do not change backend challenge schemas, do not implement Conviction Lock, and add no analytics, trading, wallet or token functionality.
- Do not add new libraries unless essential and do not perform unrelated refactoring.
- Keep the MISSION video placeholder rather than inventing a video URL or building a complicated media system.

## Accepted Requirements

- Aquarium and racing share the same world, camera coordinates and parallax framework
- No camera jumps when starting or ending races
- Full-viewport-width racing with no narrow lanes
- Live market-cap and Erection Level HUD remain independent of moving planes
- Landing subtitle and permanent Controls hint removed
- Make the main aquarium background completely static relative to the viewport, cover-scaled, with no mirroring, tiling or vignette
- Fix parallax depth and occlusion so elements behind others show less camera-induced parallax, reusing the existing unified world/camera
- Restore the playable spermatozoid to white (exact existing MID-layer asset) with a subtle white glow
- Add natural tail inertia when turning for the player and, where practical, ambient swimmers
- Preserve all working functionality, existing assets, racing mechanics, MISSION timeline, challenges, navigation and saved data
- Replace MISSION | THE ERECTION | PROFILE with MISSION | JBBJ | ERECTION tabs sharing one continuous aquarium
- MISSION contains the existing racing game; JBBJ is the default landing page with the animated logo; ERECTION contains the existing $0–$10M timeline and challenges
- Profile moves to a top-right avatar icon that opens the existing profile interface
- Live market-cap and Erection Level barometer in a permanent screen-space HUD on MISSION, JBBJ and ERECTION
- Static, shared wallpaper based on the actual JBBJ token logo; if the asset is unavailable keep the existing wallpaper and report that the reference is needed
- Do not rebuild the game, delete challenges, rewrite the backend or add unrelated features
- Persistent single vertical aquarium with MISSION/JBBJ/ERECTION tabs, MISSION or ERECTION above JBBJ, JBBJ information below
- Shared velocity-limited camera controller for all vertical navigation; motion blur removed
- Parallax order: static background, far swimmers, timeline/game plane, near swimmers, fixed HUD
- RACE NOW centered; no scrolling into race before start; ABOUT THE MISSION clear of HUD; boost meter fixed; race pauses/resumes across tabs
- Restore original glowing animated market-cap moving-average line on JBBJ
- Lightweight extensible lower JBBJ information section for future token data and ICPSwap, with no trading or invented data
- CREATE visible only on ERECTION
- Collapsible searchable Challenges index sorted by market-cap target with smooth navigation to timeline cards
- Permanent fixed HUD on all tabs; profile via top-right avatar

## Verified Commands

- **typecheck**: `pnpm typecheck`
- **fix**: `pnpm fix`
- **build**: `pnpm build`

## Learnings

- Race field width comes from raceFrame.halfWidth via setRaceHalfWidth in lib/race; MidRacer.tsx is a dedicated R3F canvas reusing createSwimmerGeometry with a uTint red tint.
- The full-entries TimelineLayer is mounted for the MISSION plane only (Ascension.tsx, MissionChallenges); the centre plane mounts no timeline, so tests must navigate to MISSION first.
- Unused leftover CSS remains: .race-marker-wrap, .race-marker-line, .race-ticks-scroll, .race-ticks-r in RaceStyles.tsx and .race-tick* in index.css.
- Persistent HUD (LiveMarketCap, ReadingHud, ErectionMeter) is a plain fixed pointer-events-none z-[35] div in pages/Ascension.tsx outside SceneShift; BackgroundLayer is one static cover-fit image with a flat scrim and no transforms.
- Depth stack: FAR swimmers z-5 (parallax 0.2), MID swimmers z-7 via MidSwimmerLayer in ForegroundLayer.tsx (parallax 0.45, horizontal shift at SCENE_DEPTH.timeline), timeline z-10 (rail 1x, cards 1.12x); race layers stay at z-[41] and z-[45].
- Racer is untinted white; its glow and white SVG fallback overrides live in RacerSprite WHITE_CSS. Tail turn follow-through is turnLag() in the swimmer vertex shader driven by uTurnRate (racer, smoothed heading change in MidRacer) and gPathTurn from swimPose (ambient swimmers).
- Local browser QA of this build was inconclusive; mobile MISSION and PROFILE layouts, MISSION parallax feel, tail lag while turning and frame rate need manual checks. After exiting a race the camera stays at the race scroll position, so the hero and Race now button can stay off-screen until reload or scrolling back to the start.
- mainSection (mission|jbbj|erection) is kept separate from section in spatialNavStore; routes are /mission, / (JBBJ default), /erection, /profile overlay.
- Tab switching is opacity-only through TabFade; the aquarium only shifts for the profile overlay and the chat drawer.
- HeroBranding calls markSceneReady('chart') on mount and ForegroundLayer pins the hero wrapper to translate 0 on JBBJ.
- MISSION intro toggle sits inside the fixed market-cap HUD box; keep new MISSION controls below about 7.75rem.
- No JBBJ token logo asset exists in the project; home-bg.png stays as the wallpaper until the real logo reference is supplied.
- Vertical camera lives in src/frontend/src/lib/ascension/cameraController.ts (Y in screens: upper=-1, jbbj=0, info=1); all section navigation goes through goToSection/glideToSection in spatialNavStore.
- raceOwnsCamera() in useAscensionController.ts applies only when a race exists and mainSection is mission; a paused race must not freeze the ERECTION timeline.
- Scroll motion blur was removed on purpose; store blur is a constant 0 and swimmer shaders have no uBlur.
- CREATE is shown only on the ERECTION tab; the Challenges index is components/mission/ChallengesIndex.tsx mounted from MissionChallenges.tsx.
- Depth ordering must hold on two independent axes: camera factors in src/frontend/src/lib/ascension/config.ts (far 0.35 < plane 1 < near 1.6) and scroll parallax in src/frontend/src/lib/sperm/config.ts LAYER_CONFIGS (far 0.2 < mid 0.45 < timeline rail 1).
- spermScrollPackCover.test.ts pins LAYER_CONFIGS.mid.parallax === 0.45 and mid.parallax < 1; raising it inverts the scroll-axis depth ordering and breaks the pinned contract.
- Swimmer canvases are mounted once and never keyed on the active tab, so ERECTION and JBBJ share one world and one depth ordering; swimmer positions are a pure function of progress plus swimTime, so tab switches restore saved progress without regenerating the world.
- The app is one persistent spatial scene: Ascension.tsx mounts the swimmer canvases once (never keyed on tab) and SpatialPages.tsx positions panels; panel changes only translate the shared scene, so aquarium continuity is preserved by never remounting the swimmer layers.
- MISSION is a purely horizontal destination: SECTION_POSITION.mission = -1 pans the shared scene left while SECTION_CAMERA_ANCHOR.mission = 'jbbj' keeps the vertical camera off the ERECTION timeline; the section spring in sceneOffset.ts spans -1..1.
- Racing loops are status-gated: useRaceLoop only starts a requestAnimationFrame while a race is active, so removing the RACE NOW entry and the portalled RaceMount stops all racing loops without touching lib/race or components/race, which stay in the project unused.
- The top navigation is exactly MISSION and ERECTION plus the top-right avatar; CREATE stays gated to the ERECTION tab in Layout.tsx.
- Inherited baseline tests pin the previous three-tab navigation (branding.test.tsx, navLinksBaseline, navCoreLinksBaseline, appShellNavDialogsChat, navigation, layoutChromeBaseline, navSignInProfileBaseline, navHeroAdjacent, bountyRemoval) and must be updated when the nav changes.
- The pocketic backend lane is skipped when no backend wasm is built (no_backend_wasm), so a frontend-only change cannot produce a backend test result.
