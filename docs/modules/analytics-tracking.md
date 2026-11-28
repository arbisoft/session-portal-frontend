# Analytics Tracking Module

## Responsibility

Pushes structured Google Analytics events to the Google Tag Manager (GTM) `dataLayer` for core user interactions. Tag configuration lives in GTM; this module only emits events.

## Where It Lives

- `src/utils/analytics.ts` — `trackEvent`, `GA_EVENTS`, `ANALYTICS_CATEGORY`, `AnalyticsEventParams`
- GTM is loaded in `src/app/layout.tsx` via `<GoogleTagManager gtmId={GTM_ID} />` (`NEXT_PUBLIC_GTM_ID`). Hotjar is embedded separately in the same file.
- `.claude/agents/ga-event-tracker.md` — agent that instruments new interactions (see `CLAUDE.md`)

## API

```ts
trackEvent(event: string, category: AnalyticsCategory, params?: AnalyticsEventParams): void
```

- Does nothing on the server (`typeof window === "undefined"`).
- Calls `sendGTMEvent({ event, event_category: category, ...params })`.
- `params` values must be `string | number | boolean | undefined`.

Event names are `lower_snake_case` constants in `GA_EVENTS`. Categories are in `ANALYTICS_CATEGORY`: `auth`, `navigation`, `sidebar`, `videos_listing`, `search`, `video_card`, `video_player`, `recommendations`, `upload_video`.

## Event Catalog and Call Sites

| Area | Events (`GA_EVENTS`) | Source |
| --- | --- | --- |
| Auth | `LOGIN_CLICK`, `LOGIN_SUCCESS` (`login`), `LOGIN_FAILED` | `src/features/LoginPage/loginPage.tsx` |
| Navbar | `LOGOUT`, `NAV_LOGO_CLICK`, `NAV_DRAWER_TOGGLE`, `NAV_UPLOAD_VIDEO_CLICK`, `SEARCH_SUBMIT` (no params; the typed term is not sent), `SEARCH_CLEAR` | `src/components/Navbar/navbar.tsx` |
| Theme | `THEME_TOGGLE` | `src/components/ThemeToggle/themeToggle.tsx` |
| Sidebar | `SIDEBAR_PLAYLIST_SELECT` (the Home item still reports `playlist: "All Videos"` so historical data stays comparable), `TAG_SELECT` | `src/components/Sidebar/sidebar.tsx` |
| Videos listing | `VIDEO_SORT_CHANGE`, `VIDEO_FILTER_YEAR`, `VIDEO_FILTER_CLEAR`, `VIDEO_FILTER_REMOVE`, `VIDEOS_LOAD_MORE`, `VIDEOS_RETRY_CLICK` | `src/components/FilterSortMenu/filterSortMenu.tsx` (sort, year, clear; opened from the sidebar filter button), `src/features/VideosListingPage/activeFilters.tsx` (`video_filter_remove` with `filter: year\|sort`; `video_filter_clear` with `source: active_filters`), `videosListingPage.tsx` |
| Search results | `SEARCH_RESULTS_VIEW` (`results_count`), `SEARCH_LOAD_MORE` (`next_page`); neither sends the search term, because presenter links search by a person's full name | `src/features/SearchResultsPage/searchResultsPage.tsx` |
| Video card / slider | `VIDEO_CARD_CLICK`, `FEATURED_SLIDER_NAVIGATE` | `videoCard.tsx`, `featuredSlider.tsx` |
| Video player | `VIDEO_PLAY`, `VIDEO_PAUSE`, `VIDEO_SEEK`, `VIDEO_VOLUME_CHANGE`, `VIDEO_FULLSCREEN_CHANGE`, `VIDEO_PLAYBACK_RATE_CHANGE`, `VIDEO_COMPLETE`, `VIDEO_PLAY_ERROR` | `src/components/VideoPlayer/videoPlayer.tsx` |
| Video player (watch time) | `VIDEO_WATCH_THRESHOLD` (`title`, `threshold_seconds`) | `src/components/VideoPlayer/videoPlayer.tsx` |
| Video detail | `TAG_SELECT`, `PRESENTER_LINK_CLICK` (category `search`; only `source: "video_detail"`, never presenter name/email/id), `VIDEO_DESCRIPTION_TOGGLE` (category `video_player`; `action`: `expand`/`collapse` and `source: "video_detail"`, never the description text or title; wired through `ReadMore`'s optional `onToggle` prop), `RECOMMENDATIONS_LOAD_MORE`, `VIDEO_VIEW_COUNTED`, `VIDEO_VIEW_COUNT_FAILED`, `VIDEO_DETAIL_RETRY_CLICK` (category `video_player`; `status`: the failed request's HTTP status or RTK Query error code, sent from the "Something went wrong" retry state) | `src/features/VideoDetail/videoDetail.tsx` |
| Upload video | `UPLOAD_FILE_SELECTED`, `UPLOAD_FILE_REJECTED`, `UPLOAD_VIDEO_STARTED` (`resumed`, `size_mb`), `UPLOAD_VIDEO_PAUSED`, `UPLOAD_VIDEO_RESUMED`, `UPLOAD_VIDEO_CANCELLED`, `UPLOAD_VIDEO_INTERRUPTED` (`reason`), `UPLOAD_VIDEO_RECOVERED` (`attempts`), `UPLOAD_PENDING_DISCARDED` (`source`: `list` when deleted from the unfinished-uploads list), `UPLOAD_UNFINISHED_CONTINUE_CLICK`, `UPLOAD_UNFINISHED_WRONG_FILE` (the selected file is not the one the upload belongs to), `UPLOAD_UNFINISHED_DELETE_FAILED`, `UPLOAD_VIDEO_COMPLETED`, `UPLOAD_VIDEO_FAILED`, `UPLOAD_THUMBNAIL_SELECT` (`option`: `custom` or `auto_generated`; `source`: `picker` or `restored` on `custom`), `UPLOAD_THUMBNAIL_REJECTED` (`reason`: `invalid_type` or `file_too_large`), `UPLOAD_THUMBNAIL_WARNING` (`portrait`, `small` flags; once per chosen image), `UPLOAD_DRAFT_RESTORED` (`details_restored`, `thumbnail_restored` flags; once when a reload brings back the saved form), `UPLOAD_PUBLISH_SUBMIT`, `UPLOAD_PUBLISH_SUCCESS`, `UPLOAD_PUBLISH_FAILED`, `UPLOAD_CONFIRM_DECLINED` (`dialog`: `cancel_upload`, `remove_video`, `discard_pending` or `delete_unfinished`), `UPLOAD_CHOOSE_ANOTHER_CLICK`, `UPLOAD_PUBLISH_QUEUE_CANCELLED` (`phase`), `UPLOAD_LEAVE_GUARD` (`action`: `shown`, `stay` or `leave`; `has_video`, `has_unsaved_details`), `UPLOAD_MULTI_FILE_DROPPED` (`file_count`) | `src/features/UploadVideo/` (`unfinishedUploads.tsx`, `useUploadDraft.ts`, `videoPicker.tsx`, `uploadStatus.tsx`, `thumbnailField.tsx`, `uploadVideo.tsx`, `form.tsx`, `leaveGuardDialog.tsx`); `src/hooks/useVideoUpload.ts` (the engine events) |

Confirming a cancel or removal is not a separate event: `UPLOAD_VIDEO_CANCELLED` already fires from the upload engine, and `UPLOAD_PENDING_DISCARDED` covers a confirmed discard, so only the "keep" choice is tracked. Upload events send only counts, flags, MIME type and size (never file names, titles, tag names or presenter data).

`src/utils/analytics.ts` is the source of truth for names; params sent with each event are defined at the call sites.

## Adding a New Event

1. Add a `lower_snake_case` entry to `GA_EVENTS` (and a category to `ANALYTICS_CATEGORY` only if none fits).
2. Call `trackEvent(GA_EVENTS.X, ANALYTICS_CATEGORY.Y, { ...params })` in the interaction handler.
3. Mock `@/utils/analytics` in the component test and assert the call. The repo's 80% coverage gate applies.
4. Per `CLAUDE.md`, run the `ga-event-tracker` agent for any new or changed user-facing interaction.

## Edge Cases

- If `NEXT_PUBLIC_GTM_ID` is empty, events still push to `dataLayer` but no GTM container consumes them.
- Events are client-only; nothing is sent from server components.
