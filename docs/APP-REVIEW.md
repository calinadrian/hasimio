# Hasimio app review

Hasimio 1.0.1 combines the desktop changes shipped in Windows 1.0.0 with fixes and interface changes for desktop, Android and webOS.

## What changed

| Area | Finding | Change |
| --- | --- | --- |
| Playback | A completed episode could be selected again. A paused seek to the beginning could leave the old bookmark in place. | Continue advances to an available episode and a seek to zero updates the bookmark. |
| Playback service | A cancelled start could leave a session running. Two files in the same torrent could share a track result. | Cancel pending audio work before waiting for shutdown, stop orphaned starts and include file selection in the track cache key. |
| Device sync | Clearing 600 episodes brought back 100 watched entries on the next transfer. A late sync could still write after a profile change. | Keep compact removal records when the bookmark limit is exceeded. Check the linked identity before applying a transfer. |
| Device storage | A read failure could be interpreted as an empty collection. A failed transfer from the old Watch later list could lose the original list. | Protect unreadable data, retire the old key only after saving, and show a retry for failed writes. Report failed manual watch changes and Undo. |
| Extensions | The saved debrid key was selected by a path match that could also match an external address. | Attach the key only to the built-in Torrentio manifest. Reject redirects on requests carrying private headers. No evidence of actual disclosure was established. |
| Catalogs | Invalid extension fields, a response for a different title, or incomplete season data could break browsing or replace better information. | Validate incoming records, preserve existing details, isolate cancellation between callers and retain browsed titles when a refresh fails. |
| Calendar | A date without a time could land on the previous day in time zones west of UTC. | Use local midnight for date-only releases and preserve explicit times. |
| Large histories | Batch actions repeatedly parsed the entire history. Progress repeatedly searched episode lists, and the inactive import form parsed history again. | Read one snapshot per batch, index episode runtimes and defer import work until a preview is open. |

## Interface

- Desktop navigation moves to a collapsible sidebar. The header groups media types, search and filters. Spotlight pairs a featured title with selectable thumbnails. Continue watching puts titles, time remaining and progress over the artwork.
- The phone layout puts the featured title and touch controls in a single frame above the filters. TV navigation stays remote-first. Cinema, OLED and user-selected colors remain available.
- Library groups the title count with the page heading. Media type stays visible on phones. The sliders button opens genre, status and sorting controls. A filtered empty state clears the search and filters on the current page.
- Poster action menus open with the arrow keys, support Escape and return focus. Pressing `/` focuses search outside text fields and dialogs. Escape clears a focused search.
- Settings groups appearance, playback, subtitles, profile and discovery, streaming services and shortcuts. TV remotes retain the continuous layout. Autoplay is available in both Settings and the player.
- Live TV distinguishes opening, reconnecting and unsupported formats. Selecting a channel from the phone guide brings the player into view without starting playback.

## Checks

| Check | Result |
| --- | --- |
| TypeScript and production web build | Passed. Vite reported large chunks for the main app and HLS player. |
| Automated suite | 88 files passed, 676 tests passed and one optional personal TV Time export test skipped. Generated release and cache trees were excluded. |
| Browser checks against source and production builds | Passed. Included keyboard menus, mobile filters, Undo, simulated storage failure and migration retry, damaged data and Live TV selection. |
| Large library | A 620-title fixture initially mounted 40 posters and restored the 1,700-pixel scroll position after returning from Progress. |
| Windows Electron and simulated phone and TV controls | 20 offline interaction flows passed, including a locally generated HLS channel. |
| Visual checks | Inspected desktop, compact and phone layouts with local artwork and test profiles. Checked both playback palettes, responsive dialogs, focus, custom colors and OLED. |
| Playback and progress | Local fixtures covered seeking, audio tracks, subtitles, player cleanup, bulk episode actions, catch-up, Undo, watch totals and reload persistence. |
| Calendar and metadata | Targeted tests passed in UTC, Europe/Bucharest and America/Los_Angeles. |
| Android and webOS | Production frontend bundles compiled for the respective browser targets. |

The browser and Electron checks used disposable profiles and local data. External stream availability, real-device sync, physical phones and TVs, and macOS integration require separate device checks. These checks cover the reviewed flows and cannot guarantee every provider or device combination.

## Repeat the main checks

Run these commands from the project root with the existing dependencies installed. The browser check uses a local Chromium installation or the path in `BROWSER_EXE`.

```powershell
npm run build
npm test -- --exclude "**/.cache/**" --exclude "**/release/**" --exclude "**/dist/**" --maxWorkers 6 --minWorkers 1
node scripts/browse-controls-smoke.mjs --production
npm run test:controls
node scripts/progress-smoke.mjs
node scripts/page-consistency-qa.mjs
node scripts/cinema-surface-smoke.mjs
```
