import type { ProgressMutation } from "@/models/Events/progress";

import conflict from "../../docs/contracts/progress-conflict.json";
import restartFinish from "../../docs/contracts/progress-restart-finish.json";
import restart from "../../docs/contracts/progress-restart.json";

import { clearWatchProgress, watchProgress } from "./watchProgress";

const playback = { event_id: 11, video_id: 22, media_version: 3, duration_s: 1000, revision: 8, resume_position_s: 42 };
const accept = async (_: number, body: ProgressMutation) => ({ ...body, revision: body.base_revision + 1 });

afterEach(() => {
  jest.useRealTimers();
});

beforeEach(() => {
  localStorage.clear();
});

it("should keep local-only resume isolated by asset and version, with no pending work after logout", () => {
  const start = () => watchProgress(playback, undefined, jest.fn());
  const progress = start();
  expect(progress.resume).toBe(0);
  progress.checkpoint(95);
  expect(start().resume).toBe(95);
  expect(watchProgress({ ...playback, video_id: 23 }, undefined, jest.fn()).resume).toBe(0);
  expect(watchProgress({ ...playback, media_version: 4 }, undefined, jest.fn()).resume).toBe(0);
  expect(localStorage.getItem("sessions:resume:11:22:3")).not.toContain("pending");
  clearWatchProgress();
  progress.checkpoint(150);
  expect(start().resume).toBe(0);
});

it("should resume an acknowledged local position when playback omits the server resume group", async () => {
  const save = jest.fn(accept);
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(500);
  await Promise.resolve();
  progress.dispose();

  const withoutResume = { event_id: 11, video_id: 22, media_version: 3, duration_s: 1000 };
  expect(watchProgress(withoutResume, save, jest.fn()).resume).toBe(500);
  expect(watchProgress({ ...withoutResume, media_version: 4 }, save, jest.fn()).resume).toBe(0);
  expect(watchProgress(playback, save, jest.fn()).resume).toBe(42);
  expect(save).toHaveBeenCalledTimes(1);
});

it("should resume from playback and serialize web updates with only the newest queued position", async () => {
  const save = jest.fn(accept);
  const progress = watchProgress(playback, save, jest.fn());
  expect(progress.resume).toBe(42);
  progress.checkpoint(57.5);
  progress.checkpoint(63);
  progress.checkpoint(65);
  expect(save).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  const [[eventId, first], [, second]] = save.mock.calls;
  expect(eventId).toBe(11);
  expect(first).toEqual({
    asset_id: 22,
    media_version: 3,
    duration_s: 1000,
    position_s: 57,
    play_session_id: expect.any(String),
    sequence: 1,
    mutation_id: expect.any(String),
    base_revision: 8,
    origin_platform: "web",
    completed: false,
    restart: false,
  });
  expect(second).toMatchObject({ position_s: 65, sequence: 2, base_revision: 9, play_session_id: first.play_session_id });
  expect(second.mutation_id).not.toBe(first.mutation_id);
});

it("should replay the original mutation after a lost reply and reload", async () => {
  jest.useFakeTimers();
  const save = jest.fn(accept).mockRejectedValueOnce({ status: "FETCH_ERROR" });
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(82);
  await Promise.resolve();
  progress.dispose();
  const resumed = watchProgress(playback, save, jest.fn());
  expect(resumed.resume).toBe(82);
  await resumed.flush();
  expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
  await jest.advanceTimersByTimeAsync(30000);
  expect(save).toHaveBeenCalledTimes(2);
});

it("should record the final acknowledgement without starting retries after unmount", async () => {
  jest.useFakeTimers();
  const save = jest.fn(accept);
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(70);
  progress.dispose();
  await Promise.resolve();
  expect(localStorage.getItem("sessions:resume:11:22:3")).not.toContain("pending");

  save.mockRejectedValueOnce({ status: 503 });
  const next = watchProgress(playback, save, jest.fn());
  next.checkpoint(80);
  next.dispose();
  await jest.advanceTimersByTimeAsync(30000);
  expect(save).toHaveBeenCalledTimes(2);
  expect(watchProgress(playback, save, jest.fn()).resume).toBe(80);
});

it("should discard local successors on a revision conflict and adopt canonical state", async () => {
  const seek = jest.fn();
  const save = jest.fn(accept).mockRejectedValueOnce(conflict);
  const progress = watchProgress(playback, save, seek);
  progress.checkpoint(70);
  progress.checkpoint(80);
  await Promise.resolve();
  expect(seek).toHaveBeenCalledWith(100);
  expect(watchProgress(playback, undefined, jest.fn()).resume).toBe(100);
  expect(save).toHaveBeenCalledTimes(1);
  progress.checkpoint(115);
  expect(save.mock.calls[1][1]).toMatchObject({ base_revision: 12, position_s: 115 });
});

it.each([
  ["restart", restart],
  ["restart through the finished zone", restartFinish],
] as const)("should replay the BE-3 %s fixture with a fresh UUID for each write", async (_, steps) => {
  const save = jest.fn(accept);
  const progress = watchProgress({ ...playback, revision: 0, resume_position_s: 0 }, save, jest.fn());
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const ids = new Set<string>();
  let writes = 0;
  for (const { position_s, write } of steps) {
    progress.checkpoint(position_s);
    await Promise.resolve();
    if (write) {
      const session = save.mock.calls[0][1].play_session_id;
      expect(session).toMatch(uuid);
      ids.add(session);
      expect(save).toHaveBeenNthCalledWith(++writes, playback.event_id, {
        ...write,
        asset_id: playback.video_id,
        media_version: playback.media_version,
        duration_s: playback.duration_s,
        position_s,
        play_session_id: session,
        mutation_id: expect.stringMatching(uuid),
        origin_platform: "web",
      });
      ids.add(save.mock.calls[writes - 1][1].mutation_id);
    }
    expect(save).toHaveBeenCalledTimes(writes);
  }
  expect(ids.size).toBe(writes + 1);
});

it("should send ordinary completion at the last 30 seconds even before 95 percent", () => {
  const save = jest.fn(accept);
  const progress = watchProgress({ ...playback, duration_s: 300, resume_position_s: 290 }, save, jest.fn());
  progress.checkpoint(5);
  progress.checkpoint(270);
  expect(save.mock.calls[0][1]).toMatchObject({ position_s: 270, restart: false, completed: true });
});

it.each([29, 950, 980])("should not carry a queued restart into a checkpoint at %i seconds", async (position) => {
  const save = jest.fn(accept);
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(960);
  progress.checkpoint(5);
  progress.checkpoint(35);
  progress.checkpoint(position);
  await Promise.resolve();
  expect(save.mock.calls[1][1]).toMatchObject({ position_s: position, restart: false, completed: position >= 950 });
  await Promise.resolve();
  progress.checkpoint(30);
  expect(save.mock.calls[2][1]).toMatchObject({ position_s: 30, restart: true, completed: false });
});

it("should not replay an invalid restart saved by a previous client", async () => {
  const save = jest.fn(accept);
  const latest = { position_s: 980, completed: true, restart: true };
  const pending = { ...latest, asset_id: 22, media_version: 3, duration_s: 1000 };
  localStorage.setItem("sessions:resume:11:22:3", JSON.stringify({ latest, pending }));
  const progress = watchProgress(playback, save, jest.fn());
  await progress.flush();
  expect(save).not.toHaveBeenCalled();
  progress.checkpoint(60);
  expect(save.mock.calls[0][1]).toMatchObject({ position_s: 60, restart: true, completed: false });
});

it("should skip a rejected write and sync the queued restart against the last accepted revision", async () => {
  const save = jest.fn(accept).mockRejectedValueOnce({ status: 400, data: { code: "invalid" } });
  const progress = watchProgress({ ...playback, resume_position_s: 950 }, save, jest.fn());
  progress.checkpoint(5);
  progress.checkpoint(980);
  progress.checkpoint(60);
  await Promise.resolve();
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1][1]).toMatchObject({ position_s: 60, restart: true, completed: false, base_revision: 8 });
  expect(save.mock.calls[1][1].mutation_id).not.toBe(save.mock.calls[0][1].mutation_id);
});

it("should keep local resume on 400 without retrying the rejected mutation or stopping future sync", async () => {
  const save = jest.fn(accept).mockRejectedValueOnce({ status: 400, data: { code: "invalid" } });
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(70);
  await Promise.resolve();
  await progress.flush();
  expect(save).toHaveBeenCalledTimes(1);
  expect(watchProgress(playback, save, jest.fn()).resume).toBe(70);
  progress.checkpoint(80);
  expect(save.mock.calls[1][1]).toMatchObject({ position_s: 80, base_revision: 8 });
});

it.each([
  { status: 401, data: { code: "token_not_valid" } },
  { status: 429 },
  { status: "FETCH_ERROR" },
  { status: "TIMEOUT_ERROR" },
  { status: 503 },
  { status: "PARSING_ERROR", originalStatus: 502 },
])("should retry the same mutation after $status before sending the newest position", async (error) => {
  jest.useFakeTimers();
  const save = jest.fn(accept).mockRejectedValueOnce(error);
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(70);
  await Promise.resolve();
  progress.checkpoint(80);
  expect(watchProgress(playback, undefined, jest.fn()).resume).toBe(80);
  expect(save).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(1000);
  expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
  expect(save.mock.calls[2][1]).toMatchObject({ base_revision: 9, sequence: 2, position_s: 80 });
  expect(save).toHaveBeenCalledTimes(3);
  expect(localStorage.getItem("sessions:resume:11:22:3")).not.toContain("pending");
});

it("should stop retrying after logout", async () => {
  jest.useFakeTimers();
  const save = jest.fn(accept).mockRejectedValueOnce({ status: 429 });
  watchProgress(playback, save, jest.fn()).checkpoint(70);
  await Promise.resolve();
  clearWatchProgress();
  await jest.advanceTimersByTimeAsync(30000);
  expect(save).toHaveBeenCalledTimes(1);
  expect(watchProgress(playback, undefined, jest.fn()).resume).toBe(0);
});

it.each([{ event_id: 12 }, { asset_id: 23 }, { media_version: 4 }])(
  "should keep local resume if the canonical record belongs to another playback %j",
  async (other) => {
    const seek = jest.fn();
    const data = { ...conflict.data, canonical: { ...conflict.data.canonical, ...other } };
    const save = jest.fn(accept).mockRejectedValueOnce({ status: 409, data });
    const progress = watchProgress(playback, save, seek);
    progress.checkpoint(70);
    await Promise.resolve();
    expect(seek).not.toHaveBeenCalled();
    expect(watchProgress(playback, save, jest.fn()).resume).toBe(70);
  }
);

it.each([
  [401, "token_invalid"],
  [403, "disabled"],
  [409, "media_changed"],
  [409, "idempotency_conflict"],
])("should keep local resume after %i %s stops sync", async (status, code) => {
  const save = jest.fn(accept).mockRejectedValueOnce({ status, data: { code } });
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(70);
  progress.checkpoint(80);
  await Promise.resolve();
  expect(watchProgress(playback, save, jest.fn()).resume).toBe(80);
  expect(watchProgress({ ...playback, media_version: 4 }, undefined, jest.fn()).resume).toBe(0);
  progress.checkpoint(95);
  await progress.flush();
  expect(save).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem("sessions:resume:11:22:3")).not.toContain("pending");
  expect(watchProgress(playback, undefined, jest.fn()).resume).toBe(95);
  clearWatchProgress();
  progress.checkpoint(100);
  expect(watchProgress(playback, undefined, jest.fn()).resume).toBe(0);
});
