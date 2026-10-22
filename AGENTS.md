# Project Guidance

## User Preferences

- Premium, cinematic, funky-playful look with Fleshy Bubblegum palette: Primary Pink #FF73A0, Hot Pink #F72578, Soft Flesh Pink #FFB3C7, Cream White #FFF4F0, Burgundy #421625, Dark Plum #1B0D15, Near Black #100B0E; predominantly dark backgrounds, cream text, vibrant pink accents
- Typography: Poppins for navigation, buttons, UI and body text; Baloo 2 ExtraBold for playful headings; no nav underlines, pink hover/active with 1.08x scale
- Homepage title is the supplied logo PNG (public/assets/images/jbbj-logo.png) with no glow, shadow or background; no standalone HOW HARD R U? slogan on the landing hero; the hero tagline paragraph must not be reintroduced
- Preserve the existing Zustand target / animated progress scroll architecture; single scroll controller, no CSS transitions on scroll layers
- Make only necessary, targeted changes; do not redesign the interface
- Smooth wheel scrolling, scroll blur and cursor attraction work for everyone: do not gate them on prefers-reduced-motion or coarse-pointer
- Debug window visual settings are saved in localStorage; approved defaults were supplied by the user and old saved values must not override them
- Final reports to the user should be grouped Completed / Partially completed / Skipped / Needs manual testing and claim only what was actually tested
- Smallest reliable change; reuse existing components, authentication, storage and backend; never auto-delete existing content
- Implement safe tasks first; skip anything needing major backend changes; keep existing Mission and Profile content as-is

## Verified Commands

- **typecheck**: `pnpm typecheck`
- **fix**: `pnpm fix`
- **build**: `pnpm build`

## Learnings

- ChallengeDetailsModal and ChallengeHeader show 'Unlocks at $X MC' instead of a deadline until live MC reaches the target; backend deadline field is unchanged, so the window itself still counts from the stored deadline.
- Local browser test could not verify: inline card video (no seeded video proof), parallax drift, signed-in posting/moderation, mobile layouts and touch taps.
- FAR swimmers render in FarSwimmerLayer (ForegroundLayer.tsx, data-testid layer-foreground-far, fixed z-[5]) between the background and the timeline (z-10); MID stays in ForegroundLayer; FAR and MID track WebGL failure and ready keys separately.
- Timeline card proof video is click-to-play: ChallengePreviewCard VideoMedia shows a gradient placeholder plus a 'Play video' button and mounts the <video> only after click; there is no separate poster frame for video proofs.
- Living Logo float: nested living-logo-bob > rock > wobble layers inside InflatedLogoHover, keyframes in index.css scaled by --ll-i; settings livingLogoEnabled (default true) and livingLogoIntensity (default 1.0, 0-2) in visualSettings with debug controls; paused by IntersectionObserver and disabled under prefers-reduced-motion.
- The hero slogan HOW HARD R U? is removed from HeroBranding; it is the headline of MissionDialog (data-ocid mission.headline). The HUD label is ERECTION LEVEL.
- The local browser test cannot observe logo float (reduced-motion reported), inline card video (no seeded video proof), card-body click while header/debug panel overlays it, or wheel/drag/autoscroll; these need manual checks.
- Chat is now ChatDrawer (components/chat/ChatDrawer.tsx, lib/chat/chatDrawerStore.ts) on the home route; a shared spring openness in lib/ascension/sceneOffset.ts shifts layers horizontally by depth on wrapper elements while vertical translate3d stays on child elements; the MID swimmer canvas is portalled to document.body at z-[39] above the drawer (z-[38]); ChatWidget and chatWidgetStore were deleted.
- ErectionMeter (components/ascension/ErectionMeter.tsx) sits left under the HUD readouts, fill from live MC via mcToProgress, handle from store progress, drag/click only call setTarget; debug keys meterThickness (6), meterHandleSize (18), meterOpacity (0.9) in visualSettings.
- Elastic overscroll lives in lib/ascension/overscroll.ts: visual-only px offset fed by discarded boundary excess in stepScrollFrame, passed as the 5th arg of store.advance and added to timeline, foreground wrappers and swimmer scrollY; progress and target stay clamped to [0,1]; ASCENSION_CONFIG.overscrollEnabled is the only switch.
- Open items for manual checks: 10+ drawer cycles, in-chat scrolling with messages, signed-in posting, overscroll feel at both ends, MID canvas now paints above HUD, mobile drawer covers the meter while open.
- Visual debug settings now persist under jbbj.visualSettings.v2 (legacy v1 key is discarded and removed on load/reset); new key meterUnfilledOpacity (default 0.2) drives the cream-white unfilled meter track; Reset to Defaults (resetAllDebugSettings in DebugOverlay) also resets spermSettings and Parallax X (ASCENSION_CONFIG, default 6).
- Timeline cards vary in height: use cardHeight(metrics, hasMedia) / placed.height, never metrics.height; media-less cards have no placeholder box. Backend has no pre-completion creator media, so only completion.proofMedia is shown on cards.
- ChallengeConnector is one straight diagonal path M0 dy L(s*e) 0 with butt caps (rail centre to card attachment dot).
- Living Logo amplitudes: bob ~8px total, rock +-1.5deg, wobble layer with coprime durations; the animation is intentionally off under prefers-reduced-motion, so a still logo on an OS with reduced motion is expected. The test browser reports reduced motion, so logo motion needs manual verification.
- HUD offsets: market cap top 3.75rem (md 4.5rem) plus env(safe-area-inset-top); ERECTION LEVEL +3.75rem; meter top follows below.
- Content publishing: backend contentState (migration 20261020_000000) holds posts, hiddenMilestones, milestoneOverrides, pledgeMedia; all content mutations in mixins/content-api.mo are admin-only (Eligibility.isAdmin); deletePledge removes demo/user pledges permanently and hideMilestone hides hardcoded milestones.
- CREATE nav button opens CreateChooserDialog (CHALLENGE -> /pledge/new, POST -> /post/new); POST page is admin-only (PostForm, MC snapshot from useMarketData with optional admin override); embeds via lib/media/embed.ts (YouTube/Vimeo).
- EntryAdminControls (components/admin) renders Edit/Delete on timeline cards and the details modal for admins only; edit dialog maps uploaded files to media kinds image/video/gif, not MIME types.
- pnpm fix reformats tester-owned __tests__ files; revert them with git checkout after running it.
- Local browser test could not verify publishing, editing or deletion with a real admin sign-in; these need manual checks on the live domain.
- Spatial nav: sections mission|erection|profile live in lib/ui/spatialNavStore.ts with routes /mission, /, /profile; a second spring axis in sceneOffset.ts composes with the drawer openness into one translate3d per layer wrapper; SpatialPages.tsx renders Mission/Profile areas and gates MC scroll input (capture pointerdown filtered to button 1 only, or Radix menus break).
- Challenge flows: /pledge/new takes a mode search param in|load|hard (default in); hooks in hooks/useChallengeFlows.ts; backend adds createPledgeWithTeaser, setPledgeTeaser (creator or admin), createProposal, acceptProposal (creates acceptor's pledge, second accept rejected), listOpenProposals, createLoadMeUp/listMyPendingLoads (stable loadState, migration 20261021_000000, pending only, never funded). Proposals carry no teaser (server limitation).
- Open proposals carousel is components/chat/ProposalsCarousel.tsx mounted in ChatDrawer; creators can edit pledge teaser via admin/CreatorTeaserDialog.
- Local browser QA of this build was inconclusive (invalid persisted report); slide/parallax feel, swimmer density at wide canvases, signed-in accept/create/admin flows and mobile layout need manual checks.
