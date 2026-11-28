# Search Results Module

## Responsibility

Displays paginated, virtualized search results for a text query, with its own loading and empty states.

## Where It Lives

| Concern            | File                                                      |
| ------------------ | --------------------------------------------------------- |
| Page component     | `src/features/SearchResultsPage/searchResultsPage.tsx`    |
| Route              | `src/app/videos/results/page.tsx`                         |
| Default params     | `src/features/SearchResultsPage/types.ts`                 |
| RTK Query endpoint | `src/redux/events/apiSlice.ts` (`getEvents` lazy variant) |

## How It Works

### Query Trigger

`SearchResultsPage` uses `useLazyGetEventsQuery` (not the eager `useGetEventsQuery` used in the listing page). This gives explicit control over when the API call fires — the query is dispatched manually inside a `useEffect`:

```ts
useEffect(() => {
  getEvents({ ...defaultParams, page_size: 10, page, search: search || undefined });
}, [search, page]);
```

The effect fires whenever `search` or `page` changes.

The page belongs to the term it was reached with. State is `pagination = { search, page }`, and the page used for the request is derived in the same render:

```ts
const [pagination, setPagination] = useState({ search, page: 1 });
const page = pagination.search === search ? pagination.page : 1;
```

So a new search term starts at page 1 straight away: if a user searches for "A", scrolls to page 3, then searches for "B", the first request for "B" asks for page 1, never page 3. `endReached` stores `{ search, page: page + 1 }`.

### Data Flow

1. `search` param is read from URL via `useSearchParams().get("search")`
2. Params are cleaned via `parseNonPassedParams` (removes empty/falsy values)
3. `getEvents` is called with `page_size: 10` and the search string
4. Results render through `Virtuoso` (single-column list, not grid)
5. `endReached` moves to the next page of the current term when `videoListings.next` is non-null

### Data Transformation

Unlike the listing page (which uses `transformVideoToCardData`), search results inline the transformation:

```ts
{
  description: event.description,
  event_time: formatDateTime(event.event_time),
  organizer: event.presenters.map(fullName).join(", "),
  thumbnail: event.thumbnail ? BASE_URL.concat(event.thumbnail) : DEFAULT_THUMBNAIL,
  title: event.title,
  video_duration: convertSecondsToFormattedTime(event.video_duration),
  video_file: event.video_file ? BASE_URL.concat(event.video_file) : undefined,
}
```

Both `thumbnail` and `video_file` are resolved to full URLs by prepending `BASE_URL`, with `DEFAULT_THUMBNAIL` as fallback.

### Render States

| Condition               | What renders                                              |
| ----------------------- | --------------------------------------------------------- |
| Loading / uninitialized | 5 skeleton cards (keyed by a fixed index array)           |
| Results found           | `Virtuoso` list with `VideoCard` in `search-card` variant |
| No results or error     | `EmptyState` showing the search term                      |
| Fetching next page      | `LoaderSkeleton` shown in `Virtuoso.Footer`               |

The `"search-card"` variant renders a horizontal card layout with a 400px-wide thumbnail on the left.

### Cache Accumulation

The page calls the same `getEvents` endpoint as the listing page, so it shares its infinite-scroll cache contract (see `CLAUDE.md`, _RTK Query Infinite Scroll Cache_): the cache key leaves out `page`, so all pages of one term accumulate in one entry; `merge` clears `results` when `page` is 1 and appends results deduped by `id` otherwise. Because a new term starts at page 1, its first response replaces the previous term's list instead of being appended to it.

### Analytics

- `search_results_view` (category `search`) fires once a page-1 response has loaded, with `results_count`.
- `search_load_more` fires in `endReached`, with `next_page`.

Neither event sends the search term: presenter links on the video detail page search by a person's full name. See `docs/modules/analytics-tracking.md`.

### Responsive Behavior

Fixed at `isLargeScreen` breakpoint (`lg+`):

- Large screens: left sidebar visible, no drawer
- Small screens: left sidebar hidden, drawer enabled
- Card height is fixed at 260px on large screens; `undefined` (auto) on small screens

## Default Params

```ts
{
  event_type: "SESSION",
  status: "PUBLISHED",
  linked_to_events: "True",
  page: 1,
}
```

Same as the listing page defaults.
