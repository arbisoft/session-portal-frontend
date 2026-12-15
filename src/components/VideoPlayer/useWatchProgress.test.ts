import { renderHook } from "@testing-library/react";
import type { MediaPlayerInstance } from "@vidstack/react";

import { useWatchProgress } from "./useWatchProgress";

it("should checkpoint only while playing, on pause, seek, background and end", () => {
  jest.useFakeTimers();
  const media = Object.assign(new EventTarget(), {
    state: { canPlay: true, ended: false, waiting: false },
    currentTime: 0,
    paused: false,
  });
  const player = { current: media as unknown as MediaPlayerInstance };
  const playback = { event_id: 1, video_id: 2, media_version: 3, duration_s: 500 };
  const key = "sessions:resume:1:2:3";
  const position = () => JSON.parse(localStorage.getItem(key) ?? "{}").latest?.position_s;
  const { unmount } = renderHook(() => useWatchProgress(player, playback));
  media.dispatchEvent(new Event("play"));
  media.currentTime = 15;
  jest.advanceTimersByTime(15000);
  expect(position()).toBe(15);
  media.currentTime = 17;
  media.paused = true;
  media.dispatchEvent(new Event("pause"));
  expect(position()).toBe(17);
  media.currentTime = 21;
  jest.advanceTimersByTime(15000);
  expect(position()).toBe(17);
  media.dispatchEvent(new Event("seeked"));
  expect(position()).toBe(21);
  media.currentTime = 35;
  window.dispatchEvent(new Event("pagehide"));
  expect(position()).toBe(35);
  media.dispatchEvent(new Event("ended"));
  expect(position()).toBe(500);
  unmount();
  jest.useRealTimers();
});
