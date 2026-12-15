import { RefObject, useEffect } from "react";

import type { MediaPlayerInstance } from "@vidstack/react";

import type { Playback } from "@/models/Events/progress";
import { SaveProgress, watchProgress } from "@/services/watchProgress";
import { ANALYTICS_CATEGORY, GA_EVENTS, trackEvent } from "@/utils/analytics";

export function useWatchProgress(player: RefObject<MediaPlayerInstance | null>, playback?: Playback, save?: SaveProgress) {
  useEffect(() => {
    const media = player.current;
    if (!media || !playback || !playback.duration_s) return;
    let disposed = false;
    let started = false;
    let restoring = false;
    const seek = (position: number) => {
      if (disposed || media.currentTime === position) return;
      restoring = true;
      media.currentTime = position;
    };
    const progress = watchProgress(playback, save, seek);
    const resume = () => {
      if (progress.resume > 0 && !started) {
        seek(progress.resume);
        if (save)
          trackEvent(GA_EVENTS.RESUME_USED, ANALYTICS_CATEGORY.VIDEO_PLAYER, {
            cross_platform: !!playback.origin_platform && playback.origin_platform !== "web",
          });
      }
    };
    const play = () => {
      started = true;
    };
    const checkpoint = () => {
      if (started && !restoring) progress.checkpoint(media.currentTime, media.state.ended);
    };
    const seeked = () => {
      if (!restoring) progress.checkpoint(media.currentTime);
      restoring = false;
    };
    const ended = () => progress.checkpoint(playback.duration_s, true);
    const background = () => {
      if (document.hidden) checkpoint();
    };
    if (media.state.canPlay) resume();
    else media.addEventListener("can-play", resume, { once: true });
    media.addEventListener("play", play);
    media.addEventListener("pause", checkpoint);
    media.addEventListener("seeked", seeked);
    media.addEventListener("ended", ended);
    document.addEventListener("visibilitychange", background);
    window.addEventListener("pagehide", checkpoint);
    const timer = setInterval(() => {
      if (!media.paused && !media.state.waiting) checkpoint();
    }, 15000);
    void progress.flush();
    return () => {
      disposed = true;
      clearInterval(timer);
      media.removeEventListener("can-play", resume);
      media.removeEventListener("play", play);
      media.removeEventListener("pause", checkpoint);
      media.removeEventListener("seeked", seeked);
      media.removeEventListener("ended", ended);
      document.removeEventListener("visibilitychange", background);
      window.removeEventListener("pagehide", checkpoint);
      checkpoint();
      progress.dispose();
    };
  }, [player, playback, save]);
}
