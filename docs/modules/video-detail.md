# Video Detail Module

## Responsibility

Shows a single session video with its player (including captions), metadata, view count, tags, and a paginated recommendations sidebar.

## Where It Lives

| Concern                  | File                                                  |
| ------------------------ | ----------------------------------------------------- |
| Page component           | `src/features/VideoDetail/videoDetail.tsx`            |
| Skeleton loader          | `src/features/VideoDetail/skeletonLoader.tsx`         |
| Route                    | `src/app/videos/[videoId]/page.tsx`                   |
| Detail API endpoint      | `src/redux/events/apiSlice.ts` (`eventDetail`)        |
| Recommendations endpoint | `src/redux/events/apiSlice.ts` (`recommendation`)     |
| View count endpoint      | `src/redux/events/apiSlice.ts` (`incrementViewCount`) |
| Player                   | `src/components/VideoPlayer/videoPlayer.tsx`          |

## How It Works

### Data Fetching

Both queries are skipped until the route has a `videoId`:

```ts
useEventDetailQuery(videoId ?? skipToken);
useRecommendationQuery(videoId ? { id: videoId, page } : skipToken);
```

Authentication is not checked in the component: the proxy gates the route and the BFF proxy attaches the token server-side.

`videoId` comes from Next.js route params (`useParams<{ videoId: string }>()`). The route segment is `[videoId]`, which maps to the video's `slug` field (not numeric ID) — links are constructed as `/videos/${video.slug}`.

### Errors and Redirect

The detail query's error is handled by its status (`errorStatus`, read from `error.status` when the error has one):

- **`404`, or no `videoId` in the route**: a `useEffect` on `[videoId, isNotFound]` calls `navigateTo("videos")`, so a video that does not exist sends the viewer to `/videos`.
- **`401`**: the page keeps showing the skeleton and does not redirect. `customBaseQuery` dispatches `logout()`, and `AuthSession`'s `GET /users/me` check for the same navigation gets the `401` too and replaces the route with `/login?redirect_to=<path>`, so the link the viewer opened survives the login.
- **Any other failure** (5xx, gateway, network, timeout): an `EmptyState` replaces the player and details, with the heading "Something went wrong", the text "We couldn't load this video. Please try again." and a **Retry** button. Retry fires `video_detail_retry_click` (category `video_player`, `status`: the HTTP status or RTK Query error code) and calls the query's `refetch()`. While the retry is in flight the skeleton is shown; if it fails again the retry state comes back.

### Document Title

The page title updates dynamically after the event data loads:

```ts
useEffect(() => {
  document.title = `${data?.event?.title ?? ""} - Sessions Portal`;
}, [data?.event?.title]);
```

This runs after every render where `title` changes, including the initial empty state.

### Layout

`MainLayoutContainer` receives:

- `isLeftSidebarVisible={false}` — no tag/playlist sidebar; more space for content
- `isFilterVisible={false}` — the drawer's sort/filter button is hidden (no list to filter); Home, playlists and tags stay as navigation links
- `shouldShowDrawer={true}` — hamburger drawer available on all screen sizes
- `rightSidebar={<Virtuoso recommendations list />}` — recommendations are injected into the right sidebar slot, hidden on mobile (`xs: none, md: block`)

### Recommendations Infinite Scroll

The recommendations use the same accumulation cache strategy as the video listing:

- `serializeQueryArgs`: keyed by `endpointName-id` (i.e. all pages for one video share one cache entry)
- `merge`: resets `results` to `[]` when `page` is 1 (`arg.page ?? 1`), otherwise appends unique results by ID; always updates `count` and the pagination cursors
- `forceRefetch`: `lodash/isEqual` on args

The scroll trigger lives inside `Virtuoso.endReached`:

```ts
endReached={() => {
  if (!isRecommendationsFetching && recommendationsData?.next) {
    setPage((prev) => prev + 1);
  }
}}
```

Page starts at 1, increments on scroll. The `page` state lives in the component, not in the URL.

### Video Player

`VideoPlayer` receives:

- `videoSrc`: `getVideoStreamUrl(data.event.slug)` → `/bff/video/<slug>`, a same-origin, cookie-authenticated stream. The backend's `video_file` is an API path used only as a "has a video" flag; the video file itself is never referenced by URL, so a copied link does not play outside a logged-in session. The player passes it to Vidstack as `{ src, type }` with `type` taken from the backend's `video_type` for this video (the URL has no extension to infer the format from). The player maps it to Vidstack's spelling (`video/x-msvideo` becomes `video/avi`) and falls back to `video/mp4` when it is empty, missing or not recognised. Newly uploaded videos are always MP4; older WebM files report `video/webm`. Captions are the exception: `captionsFile` still points at the backend URL.
- `posterSrc`: `data.thumbnail` or `DEFAULT_THUMBNAIL` fallback
- `posterAlt`: the event title
- `crossOrigin: true`, `playsInline: true`
- `captionsFile`: `data.captions_file` (optional)
- `onWatchThreshold`: records a view (see below)

The player is only rendered when `data.video_file` is truthy and the event has a slug. If the backend returns no video file, the player is omitted silently. The player is keyed by the event slug, so navigating to a recommended video remounts it and resets the watch-time counters.

### Captions

When `captions_file` is present, `VideoPlayer` renders a default "English" `Track` (`kind="subtitles"`). The track type is `srt` when the URL path ends in `.srt` (query string and fragment ignored) and `vtt` otherwise. Without `captions_file` no track is rendered.

### View Count

`VideoPlayer` accumulates watched video time: it adds up `currentTime` advances only while Vidstack reports `playing`, which is false while paused, buffering (`waiting`) or seeking. A step larger than one second (a seek or a source reset) is ignored. Because it counts video time rather than wall-clock time, the threshold is the same amount of video at any playback rate. Watched time keeps adding up across replays on the same page until the view is counted. After `watchThresholdSeconds` (default 30) it fires the `video_watch_threshold` analytics event and calls `onWatchThreshold` once per mounted player. `VideoDetail` then calls `useIncrementViewCountMutation` (`POST /events/videoasset/{slug}/view/`). On success the mutation writes the returned `view_count` into that video's cached `eventDetail` entry, so the page (which always renders `data.view_count`) updates, and coming back to the video while the cache entry is alive shows the counted value. A failed request is swallowed (errors are already toasted by `customBaseQuery`), leaves the cached count unchanged and is reported through the `video_view_count_failed` analytics event.

### Presenters

Each presenter in `dataEvent.presenters` renders as a `PresenterLink` (`src/features/VideoDetail/styled.tsx`, a styled `AppLink` from `@/components/AppLink`, so it does not prefetch), separated by commas. The link goes to `/videos/results?search=<full name>` (built with `getPageUrl("searchResult", { search })`), so the user lands on search results for that name. The backend `search` filter is fuzzy and also matches presenter full names, so results can include videos that only mention the name. Presenters with an empty name are not rendered. Clicking a presenter fires `presenter_link_click` with only `source: "video_detail"`; the name, email and id are never sent.

### Description

The session description renders through `ReadMore` with `maxLines={4}`: it is clamped to four lines and gets a "Show More" / "Show Less" toggle only when it overflows (short descriptions show no toggle).

### Tags

Tags from `dataEvent.tags` render as `Chip` components. Each chip links to `/videos?tag=<tagname>`, which takes the user to the listing page pre-filtered to that tag.

### Accessibility

The session details are wrapped in an `<article aria-label="Session details for <title>">`. Metadata fields (title, date, view count) have `tabIndex={0}` for keyboard navigation. The date is a `<time dateTime={event_time}>` formatted `MMM dd, yyyy`, rendered only when the event has an `event_time`. The presenters paragraph has no `tabIndex`; the presenter links are its focusable elements and show an underline on hover and `:focus-visible`.

## Key Edge Cases

| Scenario              | Behavior                                                                      |
| --------------------- | ----------------------------------------------------------------------------- |
| Missing video file    | Player skipped; metadata still shows                                          |
| No thumbnail          | `DEFAULT_THUMBNAIL` (`/assets/images/temp-youtube-logo.webp`) used            |
| Video not found (404) | Redirect to `/videos`                                                         |
| Session expired (401) | Skeleton stays; `AuthSession` redirects to `/login?redirect_to=<path>`        |
| Other API error       | "Something went wrong" `EmptyState` with a Retry button (`refetch()`)         |
| No `event_time`       | Date is not rendered; the rest of the details show                            |
| No captions file      | No caption track rendered                                                     |
| Paused / short watch  | View is not counted until 30 seconds of video have played                     |
| Buffering or seeking  | Time spent waiting for data, and seek jumps, do not count                     |
| No recommendations    | `Virtuoso` renders empty list; no empty state shown                           |
| No `videoId` in route | Queries skipped via `skipToken`; user is redirected to `/videos`              |
| Long unbroken title   | The `<h1>` wraps (`overflow-wrap: anywhere`); the page never scrolls sideways |
