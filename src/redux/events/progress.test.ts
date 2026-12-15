import { store } from "@/redux/store/configureStore";

import { eventsApi } from "./apiSlice";

jest.mock("@/constants/constants", () => ({ ...jest.requireActual("@/constants/constants"), WATCH_PROGRESS_ENABLED: true }));

const body = {
  asset_id: 22,
  media_version: 3,
  position_s: 80,
  duration_s: 600,
  play_session_id: crypto.randomUUID(),
  sequence: 1,
  mutation_id: crypto.randomUUID(),
  base_revision: 9,
  origin_platform: "web" as const,
  completed: false,
  restart: false,
};

it("should read approved progress and PUT a guarded web update to the event ID", async () => {
  const metadata = {
    event_id: 11,
    video_id: 22,
    media_version: 3,
    duration_s: 600,
    resume_position_s: 65,
    origin_platform: "ios",
    revision: 9,
    server_received_at: "2026-12-01T00:00:00Z",
  };
  fetchMock.mockResponseOnce(JSON.stringify(metadata));
  const query = store.dispatch(eventsApi.endpoints.playback.initiate("demo"));
  expect((await query).data).toEqual(metadata);
  query.unsubscribe();
  fetchMock.mockResponseOnce(JSON.stringify({ ...body, revision: 10 }));
  await store.dispatch(eventsApi.endpoints.saveProgress.initiate({ eventId: 11, body }));
  const request = fetchMock.mock.calls[1][0] as Request;
  expect(request.url).toContain("/bff/me/progress/11");
  expect(request.headers.get("x-requested-with")).toBe("session-portal");
  expect(request.method).toBe("PUT");
  expect(await request.json()).toEqual(body);
});

it("should keep progress for a refreshable 401 and clear it on logout for a terminal 401", async () => {
  const key = "sessions:resume:11:22:3";
  localStorage.setItem(key, "saved");
  const write = () => store.dispatch(eventsApi.endpoints.saveProgress.initiate({ eventId: 11, body }));
  fetchMock.mockResponseOnce(JSON.stringify({ code: "token_not_valid" }), { status: 401 });
  expect((await write()).error).toMatchObject({ status: 401, data: { code: "token_not_valid" } });
  expect(localStorage.getItem(key)).toBe("saved");

  fetchMock.mockResponseOnce(JSON.stringify({ code: "token_invalid" }), { status: 401 });
  await write();
  expect(localStorage.getItem(key)).toBeNull();
});
