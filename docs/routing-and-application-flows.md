# Routing and Application Flows

## Route Map

| Route               | Source file                         | Rendered feature/component                   |
| ------------------- | ----------------------------------- | -------------------------------------------- |
| `/`                 | `src/app/page.tsx`                  | `HomePage`                                   |
| `/login`            | `src/app/login/page.tsx`            | `LoginPage`                                  |
| `/videos`           | `src/app/videos/page.tsx`           | `VideosListingPage`                          |
| `/videos/results`   | `src/app/videos/results/page.tsx`   | `SearchResultsPage`                          |
| `/videos/[videoId]` | `src/app/videos/[videoId]/page.tsx` | `VideoDetail`                                |
| `/upload-video`     | `src/app/upload-video/page.tsx`     | Upload page wrapped in `MainLayoutContainer` |

## Navigation Helper

`src/hooks/useNavigation.ts` centralizes route generation.

Supported logical pages:

- `home` -> `/`
- `login` -> `/login`
- `videos` -> `/videos`
- `searchResult` -> `/videos/results`
- `videoDetail(id)` -> `/videos/:id`
- `uploadVideo` -> `/upload-video`

It provides:

- `getPageUrl(page, params)`
- `navigateTo(page, params)`

## Authentication Flow

Authentication is handled by the proxy in `src/proxy.ts` and server actions in `src/app/login/actions.ts`.

### Proxy Rules (`proxy.ts`)

The proxy intercepts requests to enforce authentication:

1. Fails closed: every route requires valid authentication except `/login` (`PUBLIC_ROUTES = ["/login"]` in `src/constants/constants.ts`)
2. Redirects unauthenticated users to `/login` with `redirect_to` parameter
3. Redirects authenticated users to a validated `redirect_to` on any route (e.g. `/videos?redirect_to=/videos/it`), and away from `/login` to `/videos` when none is given
4. Redirects root path `/` to `/videos`

The proxy only checks the cookie's expiry. `AuthSession` (mounted in the root layout) then verifies the token with `GET /users/me` on load and on every navigation to a non-public route, and redirects to `/login?redirect_to=<path>` on `401` (see [Authentication](./modules/authentication.md#session-verification-get-usersme)).

### Server Actions (`actions.ts`)

- `loginAndSetCookie`: Receives the Google OAuth `access_token` via `FormData`, calls `POST /api/v1/users/login` on the server, sets an HttpOnly `access` cookie (expiry derived from JWT `exp` claim), and returns the session data. The client component then dispatches `loginActions.login(data)` to update Redux state.
- `logoutAndClearCookie`: Deletes the `access` cookie and calls `redirect("/login")`

## Login Flow

Observed sequence:

1. User visits `/login`
2. `LoginPage` reads `redirect_to` from URL params, falling back to `getLocationSearch()` (`src/utils/browserLocation.ts`, a wrapper over `window.location.search`)
3. `redirect_to` is validated using `isValidInternalRedirectPath` (prevents external redirects)
4. `LoginPage` invokes Google OAuth using `useGoogleLogin`
5. On success, the frontend sends the Google `access_token` as `auth_token`
6. Request is sent to `POST /users/login`
7. On success, the app navigates to the validated `redirect_to` path or defaults to `/videos`
8. On failure, a notification is shown

## Videos Listing Flow

`VideosListingPage` supports:

- featured video slider when no tag/playlist/search/year filter is active
- lazy event loading through RTK Query
- virtualized scrolling with infinite loading using `react-virtuoso`
- sort/year filtering (controlled from the sidebar Home item, not from the page itself)
- retry handling for failed loads
- empty states for no results

Recognized search params:

| Param      | Purpose            |
| ---------- | ------------------ |
| `tag`      | filter by tag      |
| `playlist` | filter by playlist |
| `search`   | text search        |
| `order`    | sort ordering      |
| `year`     | year filter        |

## Search Results Flow

The route's `page.tsx` redirects to `/videos` when `search` is missing, empty or whitespace-only, so the results page never renders with a blank term.

`SearchResultsPage`:

- reads and trims `search` from query params
- requests paginated results with `page_size: 10`; the page is tied to the term, so a new term starts at page 1
- uses `Virtuoso` for incremental rendering
- renders a no-results state when data is absent or error occurs

## Video Detail Flow

`VideoDetail`:

- reads `videoId` from route params
- fetches event detail and recommendations
- updates document title after data loads
- redirects to `/videos` when the video is not found (`404`) or the route has no `videoId`; leaves a `401` to `AuthSession`'s login redirect; shows a "Something went wrong" state with a Retry button for any other error (see [Video Detail](./modules/video-detail.md#errors-and-redirect))
- renders:
  - video player
  - session title and metadata
  - expandable description
  - clickable tags linking back to filtered listings
  - recommendations sidebar with virtualized infinite loading

## Upload Flow

The upload route (`/upload-video`) is available to authenticated staff users only. `FileUpload` reads `selectIsStaff` and redirects everyone else to `/videos`; the Navbar menu entry is gated the same way. There is no feature flag.

- `FileUpload` always renders `VideoForm`: the whole form is visible from the start and the file picker (`VideoPicker`) or the upload status panel (`UploadStatusPanel`) is its "Video" section, depending on whether a file is chosen
- Selecting a file starts the upload immediately (`useVideoUpload`: resumable chunks through the BFF proxy; pause, resume and cancel are offered while it runs; unfinished uploads from earlier visits are listed above the form with Continue and Delete). Cancelling returns to the picker and keeps what was typed
- `VideoForm` collects: title, presenters, session date, description, thumbnail, playlists, tags. Submitting before the upload finishes queues the publish (it can be cancelled) until the video asset id is available
- While a video is chosen or the form is edited, leaving the page asks for confirmation (`useLeaveGuard`)
- Publishing calls `createEvent` (creating new tags first via `createTag`), then navigates to the new video detail page

## Feature Flag URL Override

`useFeatureFlags` supports URL-based overrides for local development and testing. Append the feature name as a query parameter to any page:

```
/videos?darkModeSwitcher=true
```

| URL value            | Effect                                            |
| -------------------- | ------------------------------------------------- |
| `?featureName=true`  | Force-enables the feature regardless of config    |
| `?featureName=false` | Force-disables the feature regardless of config   |
| (absent)             | Uses the value in `src/constants/featureFlags.ts` |

This override applies only to the current page load and is not persisted.
