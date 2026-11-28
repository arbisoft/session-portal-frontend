# State Management and API Layer

## Redux Store Overview

The store is configured in `src/redux/store/configureStore.tsx`.

Current reducer composition includes:

- `login`
- `api` (RTK Query reducer path)

## Persistence Strategy

`redux-persist` is enabled with:

- storage: web local storage in the browser
- noop storage fallback for non-browser execution
- persist key: `session-portal`
- version: `2`, with migrations in `src/redux/store/configureStore.tsx`
  - v1 scrubs legacy `access`/`refresh` tokens persisted by v0
  - v2 defaults `user_info.is_staff` to `false` for sessions persisted before the field existed (staff users get the real value on next login)
- whitelist: `login`
- transform filter: only `session` is persisted from the login slice

## Provider Composition

`src/redux/store/provider.tsx` wraps the app with:

- Redux `Provider`
- `PersistGate`

## Base API

`src/redux/baseApi.tsx` defines a shared RTK Query API instance:

- reducer path: `api`
- base query: `customBaseQuery`
- tag types: `["Event", "Tag", "Playlist", "Recommendation"]`

## Server Actions

Authentication operations use Next.js server actions for security:

- Located in `src/app/login/actions.ts`
- `loginAndSetCookie`: Validates Google OAuth token, sets HttpOnly cookie, returns session data for Redux
- `logoutAndClearCookie`: Clears authentication cookie and redirects to login

These actions complement client-side Redux state management by handling secure server-side operations.

## Server Actions

Authentication operations use Next.js server actions for security:

- Located in `src/app/login/actions.ts`
- `loginAndSetCookie`: Validates Google OAuth token, sets HttpOnly cookie, returns session data for Redux
- `logoutAndClearCookie`: Clears authentication cookie and redirects to login

These actions complement client-side Redux state management by handling secure server-side operations.

## Custom Base Query Behavior

`src/redux/customBaseQuery.ts` adds shared request behavior:

| Behavior              | Description                                                |
| --------------------- | ---------------------------------------------------------- |
| Base host             | `/bff` (BFF; forwards to `${NEXT_PUBLIC_BASE_URL}/api/v1`) |
| Authorization         | Added server-side by the proxy from the HttpOnly cookie    |
| Unauthorized handling | Dispatches `logout()` on `401`                             |
| Error normalization   | Uses `parseError`                                          |
| User feedback         | Shows toast notifications by default                       |

## Login State

### Slice

`src/redux/login/slice.ts` stores:

```ts
{
  session: {
    refresh,
    access,
    user_info: {
      avatar,
      first_name,
      full_name,
      last_name
    }
  },
  error,
  isLoading
}
```

### Selectors

`src/redux/login/selectors.ts` exposes:

- `selectUserInfo`
- `selectIsLoading`
- `selectIsStaff`
- `selectCurrentUser` (server-verified user from `/users/me`, `null` until verified)
- `selectIsAuthenticated`
- `selectUserRole`

### Login API

`src/redux/login/apiSlice.ts` injects a mutation and a query:

| Hook                | Method | Endpoint       |
| ------------------- | ------ | -------------- |
| `useLoginMutation`  | `POST` | `/users/login` |
| `useLazyGetMeQuery` | `GET`  | `/users/me/`   |

`getMe` runs with `showErrorToast: false`. On success the login slice stores the result in `currentUser` (not persisted) and syncs the profile fields of `session.user_info`; `logout` resets both. `AuthSession` triggers it with the lazy hook.

Request body:

```json
{
  "auth_token": "<google-access-token>"
}
```

Example response shape:

```json
{
  "access": "<jwt-or-access-token>",
  "refresh": "<refresh-token>",
  "user_info": {
    "avatar": "https://example.com/avatar.png",
    "first_name": "Alex",
    "full_name": "Alex Example",
    "last_name": "Example"
  }
}
```

### Authentication notes

- Google OAuth is initialized in `src/app/layout.tsx` through `GoogleOAuthProvider`.
- The frontend sends the Google access token to `POST /users/login` as `auth_token`.
- The BFF proxy attaches `Authorization: Bearer <token>` from the HttpOnly cookie; `customBaseQuery` never sees the token.
- A `401` response dispatches `logout()` from `src/redux/login/actions.ts`.

## Events API

`src/redux/events/apiSlice.ts` injects event-related queries.

### Available queries

| Hook                               | Endpoint                                   | Purpose                         |
| ---------------------------------- | ------------------------------------------ | ------------------------------- |
| `useEventDetailQuery`              | `/events/videoasset/{id}/`                 | Single event/video asset detail |
| `useEventTagsQuery`                | `/events/tags/?linked_to_events=True`      | Tag list                        |
| `useGetEventsQuery` / lazy variant | `/events/all/`                             | Paginated event listing         |
| `useEventTypesQuery`               | `/events/event_types/`                     | Event type list                 |
| `useRecommendationQuery`           | `/events/recommendations/{id}/`            | Recommendations for a video     |
| `usePlaylistsQuery`                | `/events/playlists/?linked_to_events=True` | Playlist list                   |
| `useAllTagsQuery`                  | `/events/tags/`                            | All tags (upload form)          |
| `useSearchUsersQuery` / lazy       | `/users/search/?q=`                        | Presenter search (upload form)  |

### Available mutations

| Hook | Endpoint | Purpose | Invalidates |
| --- | --- | --- | --- |
| `useIncrementViewCountMutation` | `POST /events/videoasset/{slug}/view/` | Record a view after the watch threshold | - |
| `useCreateTagMutation` | `POST /events/tags/` | Create a tag from the upload form | `Tag` |
| `useCreateEventMutation` | `POST /events/` (multipart) | Publish an uploaded video as an event | `Event`, `Playlist`, `Tag` |

The video file itself is not an RTK Query endpoint: `src/hooks/useVideoUpload.ts` drives the resumable upload engine in `src/services/resumableUpload/`, which sends chunks with `fetch` through `/bff` (streamed `Blob` bodies with per-chunk abort and retry, and no error toast per transient failure). Upload state lives in the hook, not in Redux; only a small resume record (session id, file fingerprint, confirmed bytes) is kept in `localStorage`.

Example event detail request:

```text
GET /events/videoasset/{id}/
```

Example recommendation request:

```text
GET /events/recommendations/{id}/?page=1&page_size=10
```

### Caching / pagination behavior

Observed custom behavior includes:

- custom `serializeQueryArgs`
- result merging for virtualized scrolling; fetching page 1 again resets the list (both `getEvents` and `recommendation`)
- duplicate prevention by event ID
- `forceRefetch` using `lodash/isEqual`

## Error Handling

`src/redux/parseError.ts` normalizes error payloads from different shapes:

- server errors
- strings
- arrays
- nested objects
- null/undefined object values

The result format is:

```ts
type ErrorType = {
  statusCode: number | string;
  message: string;
  details?: Record<string, string>;
};
```

## Notes and Gaps

- `invalidatesTags` is used only by the upload-related mutations (`createTag`, `createEvent`); `incrementViewCount` does not invalidate anything. Instead, its `onQueryStarted` writes the returned `view_count` into the `eventDetail` cache entry for the same slug with `updateQueryData`, so no refetch is needed. A failed request leaves the cache unchanged.
- Only frontend-visible API paths are documented here; backend response contracts may be broader than the inferred model types.
- The repository does not include canonical backend error response examples, so exact non-`401` error payload shapes should be confirmed from the backend service.
