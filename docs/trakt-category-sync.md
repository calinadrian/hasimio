# Trakt category sync

The library view combines title sources. It does **not** make every visible title a local Watch Later item or Trakt watchlist entry. These modules keep collection, list, and season/episode watchlist memberships in an independent profile-scoped, compressed cache. Connecting/disconnecting accounts does not alter remote memberships. Disconnect purges this account-specific cache, not the local library or playback history.

## Imported memberships

- **Collection**: authenticated `/sync/collection/movies` and `/sync/collection/episodes`, including specials. Individual episodes remain separate memberships, while one parent show appears in Library. Owned media and finished episodes are different things.
- **Owned personal lists**: `/users/me/lists`; paginated list content includes movie, show, season, episode, parent series, and list name. Season and episode entries stay distinct without inventing watched progress. Legacy non-media entries are reported, not converted to films. Titles with only a Trakt ID keep that identity and are labeled as lacking a catalog match.
- **Liked/shared lists**: `/users/likes/lists` and `/users/me/lists/collaborations`, then each list's validated owner and numeric ID; visible in Library but not edited from this interface. Owned lists appearing in multiple directories are requested only once.
- **Watchlisted individual seasons/episodes**: `/sync/watchlist/{seasons|episodes}/rank/asc`, visible as a separate read-only source, not a series-level watchlist add.
- **Scope**: dynamic smart lists resolve searches over the catalog; those results are not imported as saved memberships. This is not a Trakt account backup and does not include reviews, ratings, social data or one event for every rewatch. History and playback are managed independently by their existing sync paths.

## Safety

Pulls send only GET requests to content endpoints. Counts and page numbers are validated when supplied; repeated pages, incomplete collections/lists and paging changes fail closed. For an owned list with a timestamp available, its updated timestamp is checked after reading items. Collection readback checks its movie/episode activity timestamps. Entries that lose catalog matches stay visible in the report. An incomplete category keeps its last verified cache marked stale; a denied first read is unavailable, not zero. A 429 stops further category network requests for that run. Account-tier limits and unavailable permissions are reported; they are not bypassed.

Remote edits require pressing the specifically labeled membership action for the chosen category and item in Trakt settings. The receiver checks the target is an owned personal list or Collection and verifies membership again before writing. It never uses missing or stale snapshots to send deletes. Collection allows one movie or one specific episode per click, because a show/season mutation in this API expands to numerous episodes, and re-adding a collectible can overwrite existing technical metadata. The provider does not offer a conditional membership mutation: refresh if an edit is made concurrently in another client. Batched destructive reconciliation, list creation/deletion, and remote watch-history mutations are deliberately not part of this feature.

Contracts checked in the [official Trakt API source](https://github.com/trakt/trakt-api/tree/d3fa6239c6ae312f2c05b30e8daeee672b9699c8/projects/api/src/contracts): `sync/index.ts`, `users/subroutes/userLists.ts`, `users/index.ts`, `smart_lists/index.ts`. See the [API rate-limit guide](https://developer.trakt.tv/docs/rate-limiting). Tests use only local fixtures, never an authenticated account.
