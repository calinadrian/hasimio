---
name: Hasimio
description: Crimson, jet black and warm ivory media browsing with quality-first playback.
colors:
  accent: "#b5122a"
  background: "#111111"
  sidebar: "#111111"
  header: "#111111"
  panel: "#1e1e1e"
  source: "#2b2b2b"
  source-hover: "#343434"
  primary: "#b5122a"
  primary-hover: "#800020"
  control: "#343434"
  primary-text: "#f5f0e6"
  text: "#f5f0e6"
  muted: "#bcbcbc"
  line: "#3e3e3e"
  active-navigation: "#b5122a"
  active-navigation-text: "#f5f0e6"
  field: "#2e2e2e"
  field-border: "#5e5e5e"
  tag: "#474747"
  tag-text: "#d1d1d1"
  seeders: "#cdcdcd"
  codec-note: "#dddddd"
  codec-note-background: "#434343"
typography:
  display:
    fontFamily: "Manrope, sans-serif"
    fontSize: "74px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "12px"
  headline:
    fontFamily: "Manrope, sans-serif"
    fontSize: "36px"
    fontWeight: 650
  title:
    fontFamily: "Manrope, sans-serif"
    fontSize: "24px"
    fontWeight: 700
  body:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "16px"
    lineHeight: 1.55
  label:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "15px"
    fontWeight: 600
  source:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "17px"
    fontWeight: 600
  small:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "13px"
rounded:
  tag: "3px"
  field: "4px"
  control: "12px"
  poster: "7px"
  dialog: "9px"
spacing:
  compact: "8px"
  small: "12px"
  regular: "16px"
  source: "20px"
  section: "32px"
  desktop-gutter: "42px"
components:
  button-primary:
    textColor: "{colors.primary-text}"
    rounded: "{rounded.control}"
    padding: "11px 19px"
    height: "46px"
  source-row:
    backgroundColor: "{colors.source}"
    rounded: "{rounded.control}"
    padding: "20px"
  source-row-hover:
    backgroundColor: "{colors.source-hover}"
  quality-select:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
    rounded: "{rounded.field}"
    height: "48px"
---

# Design System: Hasimio

## Overview

Crimson is the default theme. The player stage stays black and artwork retains its original colors. Cinema uses amber and warm charcoal. OLED uses ice blue on pure black. Each theme stores five independent profile colors. Existing custom selections, hover and control colors carry over to Cinema and OLED until a palette is saved.

## Colors

In Settings → Appearance, the five profile colors control selection, background, text, controls and hover. Preview changes before applying them. Restore defaults returns the preview to the original five colors. Text on solid controls is paired for readable contrast. Keyboard focus stays distinct from hover and selection.

Use crimson for primary actions and selected buttons, charcoal for secondary actions, burgundy for hover, and warm ivory text over the jet black canvas. The role colors in src/interface-palette.ts feed src/interface-palette.css and src/playback-palette.css. Graphite and Mineral remain available as base surfaces for playback and sources.

## Typography

Use Manrope for headings and DM Sans for controls and body text. Body and poster titles remain 16px; common supporting text is 13–15px. Shelf headings are 24px, page headings 32–36px, and source-provider names 17px. The spotlight has its separate large, widely tracked title. Keep useful information readable at ordinary browser zoom.

## Layout

Desktop uses a collapsible 204–244px navigation rail with a profile and sync menu at the bottom. The compact rail is 78px wide and is the default in windows narrower than 1040px. At 760px and below, the phone layout uses a bottom tab bar and a separate More menu. The desktop header holds media type tabs, search and a Filters button. Discover puts the title, playback controls and selectable Spotlight lineup on a shared panoramic backdrop. Small windows keep previous and next controls over the artwork when the lineup cannot fit. On phones the title and actions sit over the artwork. Continue watching pairs title, remaining time and a progress bar directly on the desktop thumbnail. Poster cards come in three sizes, chosen with a Small / Medium / Large switch in the Discover, search and Library filters and remembered per device and profile. Medium shows five posters per row, six at 1600px, four below 1150px and two on mobile; Small shows seven, eight, five and three; Large shows four, five, three and two. Continue watching and Top 10 rows scale with the choice. Phone and TV builds keep their own sizes. Swipe, trackpad, keyboard focus and arrow navigation remain available; native horizontal scrollbars are hidden. Poster titles can wrap to two lines without reserving empty height; year/type metadata follows with a 5px margin.

Sources opens inside the existing title dialog. A wide, shaded crop identifies the movie or episode alongside Auto-select & play. Quality choices, sorting and refresh share one toolbar that stays visible in long desktop lists. On phones the sort and refresh controls move below the quality options. Each row groups the provider and release format, size and availability, audio and subtitles, and a distinct Play or Open action. Release details expands in place. Back returns to the title at the previous scroll position and restores focus to the source control or movie quality shortcut.

The calendar starts with up to three upcoming releases. Each title has a landscape image, its date and the local time when available. The month heading opens the month and year picker. The desktop grid shows artwork, titles and episode numbers with a count for additional releases on a date. Today has a white circle and the selected day has an outline. Phones use up to three dots below a date. Selecting a day reveals its agenda alongside the grid on desktop or below it on smaller screens. An agenda entry opens the specific episode. Arrow keys move across dates and month boundaries. Tracked titles include titles without announced dates.

Extensions use divider-separated rows and a stacking installation form.

## Elevation & Depth

Most hierarchy comes from surface color and thin dividers. Photography uses dark directional shading. Dialogs retain their dark backdrop and existing soft shadow; source rows use no individual shadows. Hover and focus remain distinct. Reduced-motion preference disables animation and smooth scrolling.

## Shapes

Controls and action buttons use 12px corners (`--radius-control`). Posters use 7px corners; dialogs use 9px corners. Small codec and release-format chips use 3px corners. Avatars and today/saved markers remain circular.

## Components

### Live TV

Live TV fits the video stage, active channel, filters and complete rows of channels into the window. Search in the header filters the guide. Previous, Next and the page selector browse longer lists. On a phone the player sits above the guide.

Watch channel starts video explicitly. Reload, stream selection, Stop and fullscreen remain reachable without scrolling. Cool-ETV checks the official directory on opening the guide, while visible every 15 minutes, and on a failed connection. Its refresh control shows the last update or saved-server fallback. Keep provider pages and their controls outside the app.

### Achievements

Each collection has one achievement. Progress counts the 56 collections and deduplicates watched titles across them. Cards put the next title and checklist on one line. The timeline and checklist use the same order and completion data.

### Quality-first playback

Only qualities supplied by sources appear. Known tiers are 720p, 1080p, 2K/1440p, 4K/2160p and SD. Unspecified quality stays explicit. Default to 1080p when available, then 720p. Selecting a quality filters the source list; it does not start playback. Sorting uses seeders or actual file size, with unknown sizes last.

Each row shows provider, release format and codec where known, then size and seeders. Long release filenames and original extension details remain under the native Release details disclosure. Play performs the existing playback action. Empty, loading, partial-failure and unsupported-source states remain explicit.

### Controls and accessibility

Use native labeled selects with consistent grey field treatment and 48px minimum height. Default action buttons remain 46px high; source Play actions are at least 44px. Focus uses a 2px white outline with a 4px offset. Icon-only controls retain accessible names.

### Browsing and feedback

Poster shelves retain saved marks (left off in the Library, where every title is saved), keyboard focus and hover overlays. Toasts, buffering and extension settings inherit the grey surfaces. The torrent buffering screen keeps cancellation visible, supports file selection and shows actionable failure recovery. Its status strip shows actual peer and transfer data.

Removing a library title or an extension shows a toast with Undo; the toast pauses while hovered or focused and renders inside the details dialog when it is open.

### Resume and one-click play

Discover opens with a Continue watching shelf built from playback history, newest first. Library has a dedicated Continue watching button above its fitted grid. Finished movies and series whose last episode is finished drop out. Only titles already known from the library or loaded catalogs can appear. A featured spotlight title is left out of the shelves below it. On phones the title and metadata sit over the lower edge of the artwork, with playback, More info and Save on one row. The spotlight shows the most recent unfinished title with a backdrop, labelled Continue watching with its episode and a thin white progress line, and offers Resume. Otherwise it shows the first live catalog title with a backdrop and description, labelled by media type; the offline starter pick appears only when no catalog loaded. Spotlight data comes from the title itself, the desktop description uses at most two lines, and a text title stands in for missing or dark logos.

More info opens a dialog up to 1040px wide. The title, facts, synopsis, progress and actions sit over shaded backdrop art. Poster artwork serves as a fallback. Play or Resume uses automatic source selection. Sources opens manual selection for the current movie or episode. Movie quality shortcuts open the matching source list without starting playback. At desktop width the Video quality section places resolutions, source counts and known file size ranges in one compact row, separated by fine dividers. Phones use full-width rows with at least 44px of touch height. The recommendation has a check badge. The title and Sources views use ivory primary actions, a muted warm highlight for hover and a persistent check on the selected filter. A separate 2px focus ring supports keyboard use. User-defined colors take precedence. Close stays accessible as the dialog scrolls, and computer and phone layouts keep playback and Sources actions in the header once the main controls scroll out of view.

Series list episodes by season: season chips for up to six seasons, otherwise a Season select showing episode counts (Specials last), above a divider-free list that shows ten episodes and expands with Show all, so the dialog keeps a single scroll area. Each row shows the episode number, title, air date or Date unannounced, an Upcoming chip, and a watched toggle or progress bar. The selected episode uses a quiet grey surface, a fine neutral perimeter outline and a softly filled number tile. No side accent bar is used. Watched indicators are compact circles within 44px hit targets, and keyboard focus remains distinct. The selected row is scrolled into view. When TVmaze is slow, Hasimio Titles first answers with IMDb's episode list, which has no air dates and placeholder names. The dialog stays usable and asks again (up to four times, 1.5 s apart) until TVmaze's dated list replaces it; a partial list never overwrites episode names already known. Background Library and Progress refreshes save each first answer at once and ask again for partial ones after the rest, up to three times. While a list is still partial, its undated episodes count as out, so a season that has aired is never called announced.

Watched tracking is manual and available at a glance: each episode row has a round check toggle for watched/unwatched. Compact Watched / Unwatched button pairs sit close together under All seasons and the selected season’s name. All seasons checks or clears every season; the season pair affects only the displayed season (including Specials). Both scopes offer Undo. Checking an episode offers to catch up every earlier unwatched episode, and when episodes before the selected one are still unwatched a compact bar above the list keeps Mark previous watched available. Movies offer the same Watched toggle beside Save. Manual marks use known file or provider runtime for time watched, undo restores the exact earlier bookmarks, and checked episodes sync with playback progress across devices.

### Progress

Library and Progress on desktop and phones use a shared grid. Measure space below the toolbar, reserve a visible footer and fit complete rows of posters with title and metadata. Support numbered pages, previous and next, Page Up and Page Down, and an explicit result range. Search, filters and sorting reset the page. Clamp the page if results shrink. Library remembers the page across navigation and offers watch status, sort order and a Continue watching view.

Progress shows time watched against artwork from the last title. The other totals appear beside it. TV Series, Anime, Movies and Up next have separate tabs with counts. Underline the active tab and use a filled selection for All, Watching or Finished. Search covers all categories. Series without an episode total show their watched count and omit the percentage. Up next lists in-progress, available and upcoming episodes with availability dates. The Activity button swaps the poster grid for a heatmap, streaks and top genres or a paged recent list. Keep the main window stationary while the TV Time import dialog scrolls independently.

## Do's and Don'ts

- Do retain the readable type scale and compact title/year grouping.
- Do expose only available qualities and preserve unspecified values honestly.
- Do keep original release information accessible without crowding the initial source scan.
- Do preserve source, calendar and library behavior when changing appearance.
- Don't suggest that seeder counts or codec badges guarantee playback.
- Don't replace the chosen grey/black system with unrelated color themes.

### Audio and dub selection

The torrent player places a labeled native Audio / dub select above the video, using the existing grey fields, 48px control height and white keyboard focus. Options come from embedded tracks, with language, title and codec when present; untagged tracks use numbered labels. Show language-discovery progress and a retry action on failure. State that audio changes restart playback and explain when a file contains only one track. The controls stack on mobile.

The player pairs Audio / dub and Subtitles selects in two equal columns, stacking on narrow screens. A local SRT / VTT chooser sits with subtitle controls; preparation and failures stay visible without blocking video. Visible torrent sources can check file headers for audio and subtitles. Rows show queued and checking states, verified languages, or a failure with a retry action. Each track line shows up to two languages and a count of the rest. Release details lists track counts and full language and codec information. Duplicate languages are grouped, while untagged tracks say Unspecified. Compatible audio is the default on every device; original audio remains an explicit option.

## Unified cinema player

Player.tsx and player.css replace the native control strip and detached settings bar with one black video stage. The title/back control sits at the top, transfer status stays compact on desktop, and bottom controls combine a buffered seek bar, transport/volume/time, audio, subtitles, download, settings, picture-in-picture and fullscreen. White marks the active track/menu and playback progress. Controls fade during playback, returning on pointer or keyboard input; keyboard focus and open menus keep them visible. The next-episode button and the offer during the credits point only at an episode that is out; after the latest aired episode the button is disabled and nothing is offered.

Menus are solid dark grey panels anchored above the toolbar, with readable native fields, an explicit close action, visible keyboard focus and internal scrolling. The subtitle panel includes file loading, size and timing. Downloads explain original-file contents and session lifetime. Mobile uses two control rows with 44px targets and a full-width menu, retaining a separate landscape layout. The playback dialog expands around the stage and hides its redundant outer close button; Back to sources remains inside the player. Fullscreen keeps all menus inside the fullscreen element.


### Device sync

Sync devices opens from the desktop profile menu, mobile More menu or TV sidebar. An explanatory row introduces encrypted sync, followed by native setup fields and explicit enable, pairing-link, TV-code and recovery choices. Linked devices show connection state, QR/link pairing, a six-digit TV approval flow and divider-separated device rows with Unlink actions. Keep recovery codes behind an explicit disclosure after initial creation. Pairing QR codes use a white quiet zone for scan reliability; no other saturated colors are introduced. On mobile the pairing columns stack, input fields remain full-width and device actions stay reachable. Offline and revoked states retain local data and explain recovery.


Sync onboarding is progressive: Start syncing is the first-device action; Connect this device is the returning-user action. A publisher default or same-origin relay is discovered automatically, with device names suggested locally. Scanned links open a clean confirmation instead of exposing encoded keys. QR instructions, TV approval and recovery files use plain language; technical fields remain in Advanced settings. An unavailable service is explained beside the disabled action, while local progress remains intact.


### Discover shelf browsing

Discovery shelves use compact round arrows beside the shelf heading that advance almost one visible row, touch and trackpad scrolling, and left/right keyboard movement between focused covers. Load the next catalog page automatically near the end; keep a compact loading indicator and explicit retry on failure. Search loads near the last visible result. Library uses explicit pages. Remove Load more from row headings. Title details provide previous/next controls within the originating shelf, fetching another page when needed. Closing details retains shelf scroll; pending navigation must not reopen a closed dialog.

Discover's All tab opens with Continue watching and New this week, then groups its rows under Movies, Series and Anime headings (30px Manrope, a thin divider above, and an "All movies/series/anime" link that switches to that tab). Each section leads with its Top 10, Because you watched, Popular and New rows, then the four category rows that best match recently watched genres, then hidden gems (and Romanian series). Rows from other extensions follow under More to explore. The Movies, Series and Anime tabs list every category and the all-time lists (Critically acclaimed, Popular and Top-rated anime) without headings. A title appears once on the page, in the first row that shows it near its start. Shelves scroll sideways only, so a mouse wheel over a row always scrolls the page.

Hovering or keyboard-focusing a poster that opens details reveals its IMDb rating and first two genres along the foot of the artwork over a dark fade. Cards that start playback on click (Continue watching) keep the Play glyph instead. The TV keeps its own focus treatment.

Poster cards keep title and year/type together without reserved blank title rows. Completed playback uses a small Watched badge on the cover, including episode context for series, rather than a 100% track. Unfinished playback shows a thin inset track at the bottom of the artwork and one compact episode/time-left line below the metadata. Controls never cover the artwork with tall side panels.

Shelf headings open a dedicated full collection grid with automatic loading as the last row approaches and Back to Discover. Search orders normalized exact names and anime aliases first, unless a far more popular title holds the query as whole words (“star” opens with Star Wars, not a little-seen series called Star), then titles whose words match or start with the query, most popular first. Top results lists only such matches, never the fuzzy typo matches that sources add; each type row (Movies, Series, Anime) keeps them after its matches. Include anime without IMDb vote counts in Top results; enforce exact priority in the local database before limiting the result page.


### Shared Apple-inspired controls

Action buttons use consistent sizes, theme-based fills, rounded corners and visible keyboard focus. Keep touch targets at least 44px high. Segmented controls use the selected color and its paired text color. All single-select dropdowns share the same rounded trigger and a dark 16px-radius, scrollable picker with grey hovered/selected options and white checkmarks; use native customizable select where supported, retaining native keyboard/type-ahead/change semantics and standard select fallback elsewhere. Apply the same system to genres, Live TV servers, seasons, source sorting/quality, Progress sorting, audio, subtitles and playback settings. Keep cards, calendar cells, media artwork, toggles and caption-color swatches semantically distinct.

Cast uses horizontally scrollable neutral person buttons with actor name, character role and a simple avatar. Clicking opens an actor credit grid with a Movies/TV series filter and Back to Discover. Search lists Actors separately, right after Top results, or first when no title matches (an actor's name). Expose index preparation, errors and Retry without blocking sources, episode selection or ordinary title search.

Actor photos load independently of credits and use IMDb IDs for matching. In More info, the Cast row shows larger portraits with the actor and character names below. Arrow keys move between people, and Home and End reach the first and last credit. Search keeps the compact horizontal buttons. Initials take the place of missing or broken portraits. Actor pages include a larger portrait, a link to the photographer and license on Commons when available, and a backdrop from the current credits.

In the desktop player, Cast to TV shows nearby screens and identifies the screen that is connecting. A failed search and an empty scan each offer another scan. The browser keeps its native casting picker.
