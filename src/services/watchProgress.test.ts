import type { ProgressMutation } from "@/models/Events/progress";

import { clearWatchProgress, watchProgress } from "./watchProgress";

const playback = { event_id: 11, video_id: 22, media_version: 3, duration_s: 1000, revision: 8, resume_position_s: 42 };
const accept = async (_: number, body: ProgressMutation) => ({ ...body, revision: body.base_revision + 1 });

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
  const save = jest.fn(accept).mockRejectedValueOnce({ status: "FETCH_ERROR" });
  watchProgress(playback, save, jest.fn()).checkpoint(82);
  await Promise.resolve();
  const resumed = watchProgress(playback, save, jest.fn());
  expect(resumed.resume).toBe(82);
  await resumed.flush();
  expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
});

it("should discard local successors on a revision conflict and adopt canonical state", async () => {
  const seek = jest.fn();
  const save = jest.fn(accept).mockRejectedValueOnce({
    status: 409,
    data: {
      code: "revision_conflict",
      canonical: {
        asset_id: 22,
        media_version: 3,
        revision: 12,
        position_s: 100,
        completed: false,
      },
    },
  });
  const progress = watchProgress(playback, save, seek);
  progress.checkpoint(70);
  progress.checkpoint(80);
  await Promise.resolve();
  expect(seek).toHaveBeenCalledWith(100);
  expect(save).toHaveBeenCalledTimes(1);
  progress.checkpoint(115);
  expect(save.mock.calls[1][1]).toMatchObject({ base_revision: 12, position_s: 115 });
});

it("should mark completion and require a restart from the beginning followed by thirty seconds", async () => {
  const save = jest.fn(accept);
  const progress = watchProgress(playback, save, jest.fn());
  progress.checkpoint(950);
  await Promise.resolve();
  expect(save.mock.calls[0][1].completed).toBe(true);
  progress.checkpoint(10);
  expect(save).toHaveBeenCalledTimes(1);
  progress.checkpoint(35);
  expect(save.mock.calls[1][1]).toMatchObject({ completed: false, restart: true });
});

it.each([
  [400, "invalid"],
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
  progress.checkpoint(95);
  await progress.flush();
  expect(save).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem("sessions:resume:11:22:3")).not.toContain("pending");
  expect(watchProgress(playback, undefined, jest.fn()).resume).toBe(95);
  clearWatchProgress();
  progress.checkpoint(100);
  expect(watchProgress(playback, undefined, jest.fn()).resume).toBe(0);
});
