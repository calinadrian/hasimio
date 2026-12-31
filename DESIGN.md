---
name: Hasimio
description: Neutral grey and black media browsing with quality-first playback.
colors:
  accent: "#e0e0e0"
  background: "#000000"
  sidebar: "#000000"
  header: "#000000"
  panel: "#181818"
  source: "#2b2b2b"
  source-hover: "#343434"
  primary: "#424242"
  primary-end: "#424242"
  primary-text: "#f9f9f9"
  text: "#ededed"
  muted: "#bcbcbc"
  line: "#3e3e3e"
  active-navigation: "#383838"
  active-navigation-text: "#f2f2f2"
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

The user requested a neutral grey/black design across the entire app. The system uses charcoal navigation, grey content surfaces, white emphasis and readable typography. The player stage and letterbox areas are pure black, with black top and bottom control gradients. Video and poster artwork retain their original colors. Artwork leads discovery; playback controls lead the stream selector. This replaces the earlier blue theme while retaining library, calendar and extension behavior.

## Colors

White marks selection, saved state and keyboard focus. Near-black charcoal separates navigation from grey panels. Source rows use a slightly lighter grey surface; hover increases separation without a floating shadow. Muted text stays readable against those surfaces. Seeders use a light grey status treatment; HEVC uses a grey codec chip, identifying compatibility information rather than promising playback success.

Primary buttons use the light accent fill (#e0e0e0) with near-black text, so each screen has one clear main action; secondary buttons use opaque grey fills without perimeter borders. Source-row Play buttons are secondary so the title's main Play stays the only light button. Shared control colors and 12px corner radii are defined in src/controls.css, loaded after surface styles from main.tsx. Shell layout, spotlight and title details remain in src/shell.css. Keep interface colors neutral; do not reintroduce blue or cyan into app chrome.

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

Live TV reuses the shell's neutral grey fields, buttons, dividers, typography and control corners around a pure black video stage. The sidebar entry reads Live TV on desktop and in the mobile tab bar. Channels are browsed across All channels, Top 100 and Favorites, with a searchable channel guide and Source/Category filters alongside the 16:9 player stage.

The idle stage centers a channel icon, title, short direct-stream explanation and the light primary Watch channel action. The active stage contains only the channel video with native video controls for playback, volume and fullscreen; the video retains its proportions against black letterboxing. Loading, slow-loading and opening-failure messages direct users to switch servers or retry. The toolbar keeps Reload and Stop reachable, stacking below 1100px. Supporting copy identifies Cool-eTv and explains that the two server pages currently reference the same stream. Keep provider websites and their controls outside this surface.

### Quality-first playback

Only qualities supplied by sources appear. Known tiers are 720p, 1080p, 2K/1440p, 4K/2160p and SD. Unspecified quality stays explicit. Default to 1080p when available, then 720p. Selecting a quality filters the source list; it does not start playback. Sorting uses seeders or actual file size, with unknown sizes last.

Each row shows provider, release format and codec where known, then size and seeders. Long release filenames and original extension details remain under the native Release details disclosure. Play performs the existing playback action. Empty, loading, partial-failure and unsupported-source states remain explicit.

### Controls and accessibility

Use native labeled selects with consistent grey field treatment and 48px minimum height. Default action buttons remain 46px high; source Play actions are at least 44px. Focus uses a 2px white outline with a 4px offset. Icon-only controls retain accessible names.

### Browsing and feedback

Poster shelves retain saved marks (left off in the Library, where every title is saved), keyboard focus and hover overlays. Toasts, buffering and extension settings inherit the grey surfaces. The torrent buffering screen keeps cancellation visible, supports file selection and shows actionable failure recovery. Its status strip shows actual peer and transfer data.

Removing a library title or an extension shows a toast with Undo; the toast pauses while hovered or focused and renders inside the details dialog when it is open.

### Resume and one-click play

Discover and Library open with a Continue watching shelf built from playback history, newest first; finished movies and series whose last episode is finished drop out. Only titles already known from the library or loaded catalogs can appear. A featured spotlight title is left out of the shelves below it. On phones the title and metadata sit over the lower edge of the artwork, with playback, More info and Save on one row. The spotlight shows the most recent unfinished title with a backdrop, labelled Continue watching with its episode and a thin white progress line, and offers Resume. Otherwise it shows the first live catalog title with a backdrop and description, labelled by media type; the offline starter pick appears only when no catalog loaded. Spotlight data comes from the title itself, the desktop description uses at most two lines, and a text title stands in for missing or dark logos.

More info opens a dialog up to 1040px wide. The title, facts, synopsis, progress and actions sit over shaded backdrop art. Poster artwork serves as a fallback. Play or Resume uses automatic source selection. Sources opens manual selection for the current movie or episode. Movie quality shortcuts open the matching source list without starting playback. At desktop width the Video quality section places resolutions, source counts and known file size ranges in one compact row, separated by fine dividers. Phones use full-width rows with at least 44px of touch height. The recommendation has a check badge. The title and Sources views use ivory primary actions, a muted warm highlight for hover and a persistent check on the selected filter. A separate 2px focus ring supports keyboard use. User-defined colors take precedence. Close stays accessible as the dialog scrolls, and computer and phone layouts keep playback and Sources actions in the header once the main controls scroll out of view.

Series list episodes by season: season chips for up to six seasons, otherwise a Season select showing episode counts (Specials last), above a divider-free list that shows ten episodes and expands with Show all, so the dialog keeps a single scroll area. Each row shows the episode number, title, air date or Date unannounced, an Upcoming chip, and a watched toggle or progress bar. The selected episode uses a quiet grey surface, a fine neutral perimeter outline and a softly filled number tile. No side accent bar is used. Watched indicators are compact circles within 44px hit targets, and keyboard focus remains distinct. The selected row is scrolled into view. When TVmaze is slow, Hasimio Titles first answers with IMDb's episode list, which has no air dates and placeholder names. The dialog stays usable and asks again (up to four times, 1.5 s apart) until TVmaze's dated list replaces it; a partial list never overwrites episode names already known. Background Library and Progress refreshes save each first answer at once and ask again for partial ones after the rest, up to three times. While a list is still partial, its undated episodes count as out, so a season that has aired is never called announced.

Watched tracking is manual and available at a glance: each episode row has a round check toggle for watched/unwatched. Compact Watched / Unwatched button pairs sit close together under All seasons and the selected season’s name. All seasons checks or clears every season; the season pair affects only the displayed season (including Specials). Both scopes offer Undo. Checking an episode offers to catch up every earlier unwatched episode, and when episodes before the selected one are still unwatched a compact bar above the list keeps Mark previous watched available. Movies offer the same Watched toggle beside Save. Manual marks use known file or provider runtime for time watched, undo restores the exact earlier bookmarks, and checked episodes sync with playback progress across devices.

### Progress

The Progress page fills the window width with no maximum. It opens with a rounded 24px hero. The artwork of the last watched title (backdrop, else poster) fades in from the right over black (at most 1180px wide), with a "Last watched" caption pill. Time watched leads in large Manrope (84px, 72px below 1150px of content and 54px on phones) with smaller unit letters. Below it, five frosted stat chips show episodes and movies watched, series started and finished, and episodes left. They sit in five columns, three below 860px and two on phones. Colour comes only from that artwork. Up next follows: 16:9 artwork cards in one row (four, five from 1700px of content, six from 2200px, three below 1150px, two below 860px, one on phones), with Show all for the rest. When there are up to two cards fewer than the row holds, the cards widen to fill it (never below two columns). A card shows the episode in progress with its percentage, or the one after the furthest watched, plus a thin completion meter. It never offers an episode that is not out: a listed episode without an air date after dated ones counts as announced, not released, so that series leaves Up next until a date appears. It lists series watched in the last 90 days, series with an episode released after the last watch within the last 60 days, and series with an episode airing within 30 days. Upcoming cards are desaturated, show the air date and come last. The Activity panel holds a year of daily watching as a Monday-first heatmap: 53 weeks, or 26 on narrow content. Four grey levels split by quartiles of active days, and every active day shares one level when all counts match. A hover tooltip gives the count, time and date. Below the heatmap sit the last seven days, the current streak and the longest streak. Bulk manual marks (several entries for one title at one moment) and imports without real dates are left out of the heatmap. Beside it, Top genres ranks five genres by time watched with fading white bars. From 1700px of content the Activity panel stops at 1180px and Top genres takes the remaining width. The panels stack below 1150px, where the genres spread into columns. Searching hides Up next and Activity but keeps the hero. Series and movies use poster grids, at least 164px per column (112px on phones). Series posters carry a 5px completion bar along the bottom edge and a white Finished pill when done. Titles without artwork show their name on a neutral card instead of an empty tile. TV Series/Anime category tabs, All/Watching/Finished filters scoped to that category, and a native sort select share one toolbar. Use spacing instead of decorative divider lines between sections. A scoped title search filters both series and watched movies without changing lifetime totals. Each page holds two full rows of posters, so page size follows the column count. Series and movies have independent previous/next controls and explicit result ranges. Reset pages after searching, filtering or sorting, and clamp them when tracked data changes. Recent activity is collapsed under an expandable section below the lists, and bulk manual marks appear there as one entry. Unknown episode totals have an explicit label and no percentage or empty progress bar. Missing episode metadata loads with bounded concurrency, with Refresh totals available. Time watched includes manual marks using episode or movie runtime, falls back to a series’ usual episode length, and reports missing runtimes explicitly. Movies follow series in the same poster grid with the watch date below. Preserve the shell's neutral colors, focus styles and existing typefaces.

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

Discovery shelves use compact round arrows beside the shelf heading that advance almost one visible row, touch and trackpad scrolling, and left/right keyboard movement between focused covers. Load the next catalog page automatically near the end; keep a compact loading indicator and explicit retry on failure. Search and Library grids retain their layout and load near the last visible result. Remove Load more from row headings. Title details provide previous/next controls within the originating shelf, fetching another page when needed. Closing details retains shelf scroll; pending navigation must not reopen a closed dialog.

Discover's All tab opens with Continue watching and New this week, then groups its rows under Movies, Series and Anime headings (30px Manrope, a thin divider above, and an "All movies/series/anime" link that switches to that tab). Each section leads with its Top 10, Because you watched, Popular and New rows, then the four category rows that best match recently watched genres, then hidden gems (and Romanian series). Rows from other extensions follow under More to explore. The Movies, Series and Anime tabs list every category and the all-time lists (Critically acclaimed, Popular and Top-rated anime) without headings. A title appears once on the page, in the first row that shows it near its start. Shelves scroll sideways only, so a mouse wheel over a row always scrolls the page.

Hovering or keyboard-focusing a poster that opens details reveals its IMDb rating and first two genres along the foot of the artwork over a dark fade. Cards that start playback on click (Continue watching) keep the Play glyph instead. The TV keeps its own focus treatment.

Poster cards keep title and year/type together without reserved blank title rows. Completed playback uses a small Watched badge on the cover, including episode context for series, rather than a 100% track. Unfinished playback shows a thin inset track at the bottom of the artwork and one compact episode/time-left line below the metadata. Controls never cover the artwork with tall side panels.

Shelf headings open a dedicated full collection grid with automatic loading as the last row approaches and Back to Discover. Search orders normalized exact names and anime aliases first, unless a far more popular title holds the query as whole words (“star” opens with Star Wars, not a little-seen series called Star), then titles whose words match or start with the query, most popular first. Top results lists only such matches, never the fuzzy typo matches that sources add; each type row (Movies, Series, Anime) keeps them after its matches. Include anime without IMDb vote counts in Top results; enforce exact priority in the local database before limiting the result page.


### Shared Apple-inspired controls

Action buttons use consistent 44px minimum heights, neutral primary/secondary fills, 12px corners and white keyboard focus. Icon actions are 44px circles. Segmented controls use an inset grey selected surface. All single-select dropdowns share the same rounded trigger and a dark 16px-radius, scrollable picker with grey hovered/selected options and white checkmarks; use native customizable select where supported, retaining native keyboard/type-ahead/change semantics and standard select fallback elsewhere. Apply the same system to genres, Live TV servers, seasons, source sorting/quality, Progress sorting, audio, subtitles and playback settings. Keep cards, calendar cells, media artwork, toggles and caption-color swatches semantically distinct.

Cast uses horizontally scrollable neutral person buttons with actor name, character role and a simple avatar. Clicking opens an actor credit grid with a Movies/TV series filter and Back to Discover. Search lists Actors separately, right after Top results, or first when no title matches (an actor's name). Expose index preparation, errors and Retry without blocking sources, episode selection or ordinary title search.

Actor photos load independently of credits and use IMDb IDs for matching. In More info, the Cast row shows larger portraits with the actor and character names below. Arrow keys move between people, and Home and End reach the first and last credit. Search keeps the compact horizontal buttons. Initials take the place of missing or broken portraits. Actor pages include a larger portrait, a link to the photographer and license on Commons when available, and a backdrop from the current credits.

In the desktop player, Cast to TV shows nearby screens and identifies the screen that is connecting. A failed search and an empty scan each offer another scan. The browser keeps its native casting picker.
