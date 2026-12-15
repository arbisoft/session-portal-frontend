# Sessions Portal web cutover

This local branch starts from `main` at `52621c6`. The spec assumes the later `dev` player. This branch brings the authenticated stream route, captions and view threshold to the Next 15 app. It leaves the staff portal and its BFF behind the VPN. It does not provision servers, migrate data or deploy anything.

## Configuration

| Setting | When | Value |
| --- | --- | --- |
| `API_UPSTREAM_ORIGIN` | Server runtime | The login action and both BFFs require HTTPS except on loopback. Use the trusted nginx origin or `http://127.0.0.1:8000` when Django is in the same network namespace. No path or credentials. |
| `NEXT_PUBLIC_API_ORIGIN` | Web build | Exact public browser origin matching Django's `PUBLIC_API_ORIGIN`, including scheme and nondefault port. Never use an internal upstream. |
| `AUTH_COOKIE_WRITE_LEGACY` | Server runtime | Set to `1` only while distributing dual readers, with the stop time unset. |
| `AUTH_LEGACY_WRITES_STOPPED_AT` | Server runtime | UTC timestamp (`YYYY-MM-DDTHH:mm:ssZ`) of the final legacy writer shutdown across the fleet. Keep it on rollback. |
| `AUTH_COOKIE_HTTPS` | Development runtime | Set to `1` to exercise HTTPS cookies outside production. Production always uses Secure cookies. |
| `NEXT_PUBLIC_WATCH_PROGRESS_ENABLED` | Web build | Defaults off. Set to `1` only after PO-6 approval and backend enablement. Rebuild to change it. |

The container build accepts the public origin and sync switch. Supply runtime variables independently to each Next instance. Browser media helpers preserve root-relative paths and accept absolute HTTP(S) URLs only from the configured origin. Route root-relative `/api/` and temporary `/media/` paths through the public edge. A standalone Next server does not serve those Django objects.

Cards, search, recommendations, posters and captions can consume either serializer phase. Signed thumbnails bypass the optimizer. Failed grants trigger a bounded detail refresh, and a full reload obtains fresh metadata. The video element uses `/bff/video/{slug}` with the session cookie. The BFF forwards GET, HEAD, Range, If-Range and If-Match with identity encoding and drops a 412 body. Only nginx may set the capability header. The generic BFF retains its custom request guard.

A detail response carries the canonical `event.slug`. The page replaces alias URLs while preserving query and fragment. An ambiguous 409 offers Search and Home. A login 403 or 409 displays account guidance without issuing a cookie. The player reports one bodyless view after 30 accumulated playing seconds and never retries it. Search analytics omit query text.

## Paired rollout and rollback

1. **Inventory before Phase 2a and again before 3b.** Record every shipped bundle hash, compiled base URL and relevant chunk from release archives. Match actual browser requests to serialized fixtures. Unknown or incompatible active builds block cutover. Verify retirement through managed endpoint evidence that affected tabs and cached builds were closed or cleared and replacements loaded. Escalate gaps to web and IT. Silence and JWT expiry do not establish retirement.
2. **Phase 1.** Confirm the paired backend baseline already offers the authenticated stream. Ship the dual-reading web bundle first. Use the reader-first cookie settings below. Keep the previous serving pair available. Install the VPN-only caption bridge and thumbnail mapping before disabling DEBUG. Verify real caption bytes, MIME, cues and off-VPN denial.
3. **M1, Phase 2a.** Apply additive migrations, freeze creates and renames during slug-claim backfill, and release the freeze after constraints and resolver checks pass. Start with Django serving. Keep raw thumbnail and caption mappings and run the matrix. Verify the nginx-marked X-Accel path and the direct Django fallback. Remove only the raw video mapping at 3a.
4. **Early M2, Phase 2b.** Complete thumbnail and caption backfills before enabling protected media. Repeat the matrix with historical PNG, JPEG, SRT and VTT fixtures. Rehearse rollback and repeat the retirement gate. Remove raw thumbnail and caption mappings at 3b, then rerun denial checks.
5. **Rollback.** Keep Phase 1 or later, additive schema, VPN and protected paths. Switch serving to Django. After 3a retain at least Phase 2a. After 3b retain at least Phase 2b. Never reopen a removed mapping. Rehearse with backend, web and operations owners present.
6. **M4.** Coordinate the HTTPS cookie writer switch, separate registrable review domain and conditional progress integration. The staff web app stays private.

### Cookie transition

Deploy `AUTH_COOKIE_WRITE_LEGACY=1` with no stop timestamp to every HTTPS reader first. During the writer switch configure a common UTC cutoff covering the last old writer, including rollback instances, and remove the legacy-write flag. Correct the timestamp to the actual final stop if it changes. A configured cutoff takes precedence over a stale flag. With neither setting, the server uses the same reader-first behavior as `AUTH_COOKIE_WRITE_LEGACY=1`. Both names are readable, but HTTPS login expires `__Host-access` and writes only `access` until the switch. This keeps logout and account changes safe on legacy readers.

A present `__Host-access` always wins, even when empty or rejected. A sole `access` survives successful requests unchanged until original expiry or the seven-day deadline. Test concurrent data and video requests twice, then rejection of a locally unexpired preferred token alongside a valid legacy token. Both BFF 401 paths, invalid page credentials and logout must expire both names with separate Set-Cookie headers, Secure, HttpOnly, SameSite=Strict, Path=/, no Domain and Max-Age=0. Confirm login is reachable afterwards. Confirm network failures retain credentials. After the writer switch, HTTPS login writes only the new JWT with lifetime bounded by exp and expires legacy. Check legacy-only denial on day eight, including rollback. Local HTTP development uses only `access` without Secure.

### Progress verification

Playback supplies event ID, video ID, media version and duration. Without approval, resume stays local until sign-out. There are no progress reads, writes or pending sync operations. With approval, test a saved iOS position, an unsaved video with revision zero, pause, seek, background, end, and 15-second checkpoints. Confirm a guarded PUT to `/bff/me/progress/{event_id}` with `origin_platform=web`. Replay a lost reply with the same immutable mutation ID, then verify a second device's revision conflict supersedes queued positions. Check completion at 95% or 30 seconds remaining, explicit restart and logout cleanup.

BE-3.1 returns the canonical snapshot plus `mutation_id` on success. A stale write returns HTTP 409 with `{detail, code: "revision_conflict", canonical: {...}}`. Compare [the shared response fixture](contracts/progress-conflict.json) with BE-3's `events/tests/test_progress.py::test_replay_conflict_and_web` and `test_empty_conflict`. The latter has revision zero and null origin and timestamp. The Jest test in `src/services/watchProgress.test.ts` reads this fixture. From the web root, run `../session-portal-backend-be3/.venv/bin/python -B tests/check_progress_contract.py` to check the same fixture against the paired backend’s conflict decision and error serializer with database calls mocked. Set `ASP_BE3_ROOT` for a different checkout. Leave sync disabled pending PO-6 approval.

The same Jest suite replays [the restart fixture](contracts/progress-restart.json), copied from BE-3 `docs/mobile/progress-restart.json` at `2037c8c`. On a 1000-second recording, completion at 950 seconds is followed by no write at 5 seconds, a single restart at 35 seconds and an ordinary checkpoint at 40 seconds. The [finished-zone case](contracts/progress-restart-finish.json) jumps from 5 to 980 seconds, writes completion without a restart, then restarts at 60 seconds. The Python check runs both fixtures through BE-3’s `advance()`. When playback omits the resume group, the player uses the local position for the same asset and media version.

Progress retries the same mutation with exponential backoff (1–30 seconds) on `401 token_not_valid`, 429, network failures and 5xx responses. The web client has no refresh token. The BFF still expires rejected cookies, so a retry requires valid credentials to succeed. Terminal authentication failures log out and clear resume. HTTP 400 drops only the rejected write and keeps the local position. Queued and future checkpoints continue from the last acknowledged revision. Other rejections, including `403 disabled`, stop sync for this player and keep the local position for this asset version.

## Local browser regression

Use Node 22.18 or later in the 22 series, OpenSSL, FFmpeg with libvpx and the Playwright Chromium binary. Run `npm run build` first. The build workflow runs the following against a synthetic upstream on loopback. The local fixture creates a temporary TLS certificate, mocks Google sign-in and serves a generated WebM clip and WebVTT cue. It binds only to ports 4443 and 48001 on 127.0.0.1. Chromium maps `portal.test` to that listener and blocks external requests.

```sh
for phase in 2a 2b rollback; do
  MEDIA_ACCEPTANCE=local MEDIA_PHASE="$phase" MEDIA_MODE=django \
    npx playwright test --config playwright.media.config.ts
done
```

This exercises the current build, Phase 1 cookies, raw and signed media paths, BFF streaming and conditional requests. The stub simulates HTTP responses. It cannot certify archived bundles, real upstream hops, X-Accel or the seven-day hold. Keep Phase 2a blocked until the staging evidence below is recorded.

## Operator browser acceptance

Use a VPN-connected staging workstation, Node 22, `npm ci` and `npx playwright install chromium`. In staging mode the dedicated config starts no web server, disables tracing, screenshots, retries and video, and skips real hosts in CI. It never stores a login state file. Use only synthetic fixture data. Keep credentials, signed URLs, storage paths and raw network captures out of reports.

Prepare four distinct HTTPS staging origins. Each needs a login action compatible with its loaded bundle. Serve the archived release with its original compiled values for the legacy rows and the new release for Phase 1. Verify each upstream and serving mode from deployment configuration and sanitized nginx/backend evidence. Test labels alone cannot establish which hop served bytes.

| Environment variable  | Web assets      | Server upstream |
| --------------------- | --------------- | --------------- |
| `MEDIA_LEGACY_NGINX`  | Archived bundle | nginx           |
| `MEDIA_LEGACY_DIRECT` | Archived bundle | Django loopback |
| `MEDIA_PHASE1_NGINX`  | Phase 1         | nginx           |
| `MEDIA_PHASE1_DIRECT` | Phase 1         | Django loopback |

Export those origins without trailing slashes. Set `MEDIA_LEGACY_CHUNK` and `MEDIA_PHASE1_CHUNK` to distinct expected JavaScript filenames from the release manifests. Set `MEDIA_SLUG`, `MEDIA_SEARCH` and `MEDIA_CUE` for a session visible on the first listing and search pages, with a visible early caption. Set `MEDIA_RAW_VIDEO`, `MEDIA_RAW_THUMB` and `MEDIA_RAW_CAPTION` to the original root-relative fixture paths for denial checks. Run the following after the operators configure each phase and mode.

```sh
MEDIA_ACCEPTANCE=staging MEDIA_PHASE=2a MEDIA_MODE=django \
  npx playwright test --config playwright.media.config.ts
```

Complete Google sign-in interactively in each browser window. Repeat for `2a`, `2b` and `rollback`, each with `django` and `xaccel`. For rollback record the X-Accel starting state and the Django rollback result. Set `MEDIA_REMOVED=3a` once videos are removed, then `3b` for full removal. The `rollback` label checks the final protected pair after 3b. For an earlier rollback use `2a` with `MEDIA_REMOVED=3a`.

The suite observes browser requests, successful generic BFF data, decoded cards and poster, rendered cues, media playback, HEAD, matching and stale If-Range, a 206 byte slice, empty 412 and removed aliases. A loopback or double origin fails the run. Confirm grant expiry and renewal with a short-lived staging fixture. Verify denied raw paths from outside the VPN separately.

For the retirement gate, choose a search with more than ten results. Set `MEDIA_PAGE_TWO_SLUG` to the first result on page two and add `MEDIA_HOLD=1` to a staging run filtered with `--grep LEGACY_NGINX` or `--grep LEGACY_DIRECT`. Keep the workstation awake for over seven days. Two loaded search tabs remain open. After expiry the first requests more results, then the operator signs in through another tab. The second loaded tab must paginate and decode the new thumbnail without a navigation or chunk fetch. Repeat for each archived build and include an intentionally incompatible compiled origin as a negative control. Record build hashes, phase, hop, mode and pass/fail only.

### Release evidence

For each archived and Phase 1 build, record a row per phase, hop and serving mode. Include both held-tab runs and the incompatible-build negative control. Use only sanitized results. Pending rows do not count as passes.

| Build hash              | Phase            | Hop             | Serving mode   | Result          |
| ----------------------- | ---------------- | --------------- | -------------- | --------------- |
| Pending                 | 2a, 2b, rollback | nginx, loopback | django, xaccel | Pending staging |
| Pending archived builds | >7-day hold      | nginx, loopback | deployed mode  | Pending staging |
