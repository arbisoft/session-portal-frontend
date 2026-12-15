"use client";

import React, { FC, useEffect, useRef, useState } from "react";

import PlayCircleIcon from "@mui/icons-material/PlayCircle";
import {
  MediaPlayer,
  MediaProvider,
  Track,
  type VideoMimeType,
  useMediaState,
  Poster,
  type MediaPlayerInstance,
  type MediaVolumeChange,
  PlayButton,
} from "@vidstack/react";
import { defaultLayoutIcons, DefaultVideoLayout } from "@vidstack/react/player/layouts/default";
import clsx from "clsx";
import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

import { ANALYTICS_CATEGORY, GA_EVENTS, trackEvent } from "@/utils/analytics";
import { isGrant } from "@/utils/media";

import { VideoPlayerProps } from "./types";
import { useWatchProgress } from "./useWatchProgress";
import "./styles.css";

const formats: Record<string, VideoMimeType> = {
  "video/mp4": "video/mp4",
  "video/webm": "video/webm",
  "video/ogg": "video/ogg",
  "video/x-msvideo": "video/avi",
};

function GrantCaptions({ src, onError }: { src: string; onError?: VoidFunction }) {
  const [content, setContent] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    fetch(src, { credentials: "omit", cache: "no-store", signal: abort.signal })
      .then(async (response) => {
        if (response.ok) setContent(await response.text());
        else if (response.status === 401 || response.status === 403) onError?.();
      })
      .catch(() => {
        if (!abort.signal.aborted) onError?.();
      });
    return () => abort.abort();
  }, [src, onError]);
  return content ? <Track content={content} type="vtt" kind="subtitles" label="English" language="en" default /> : null;
}

const VideoPlayer: FC<VideoPlayerProps> = ({
  playback,
  saveProgress,
  captionsFile,
  onGrantError,
  videoType,
  className,
  crossOrigin = true,
  height,
  onWatchThreshold,
  onVideoEnded,
  playsInline = true,
  posterAlt,
  posterSrc,
  title,
  videoSrc,
  width = "70%",
}) => {
  const player = useRef<MediaPlayerInstance>(null);
  useWatchProgress(player, playback, saveProgress);
  const videoLabel = title || posterAlt;

  useEffect(() => {
    // Subscribe to state updates.
    return player.current!.subscribe(({ ended }) => {
      if (ended) {
        trackEvent(GA_EVENTS.VIDEO_COMPLETE, ANALYTICS_CATEGORY.VIDEO_PLAYER, { title: videoLabel });
        if (onVideoEnded) {
          onVideoEnded();
        }
      }
    });
  }, [onVideoEnded, videoLabel]);

  const playedSeconds = useRef(0);
  useEffect(() => {
    const media = player.current;
    if (!onWatchThreshold || !media || playedSeconds.current >= 30) return;
    const timer = setInterval(() => {
      if (media.paused || media.state.waiting || media.state.seeking) return;
      playedSeconds.current += 1;
      if (playedSeconds.current === 30) {
        clearInterval(timer);
        trackEvent(GA_EVENTS.VIDEO_WATCH_THRESHOLD, ANALYTICS_CATEGORY.VIDEO_PLAYER, {
          title: videoLabel,
          threshold_seconds: 30,
        });
        onWatchThreshold();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [onWatchThreshold, videoLabel]);

  const isPaused = useMediaState("paused", player);

  return (
    <div style={{ width, height }}>
      <MediaPlayer
        className={clsx("player", className)}
        crossOrigin={crossOrigin}
        playsInline={playsInline}
        ref={player}
        src={videoSrc?.startsWith("/bff/video/") ? { src: videoSrc, type: formats[videoType ?? ""] ?? "video/mp4" } : videoSrc}
        title={title}
        onPlay={() => trackEvent(GA_EVENTS.VIDEO_PLAY, ANALYTICS_CATEGORY.VIDEO_PLAYER, { title: videoLabel })}
        onPause={() => trackEvent(GA_EVENTS.VIDEO_PAUSE, ANALYTICS_CATEGORY.VIDEO_PLAYER, { title: videoLabel })}
        onSeeked={(currentTime: number) =>
          trackEvent(GA_EVENTS.VIDEO_SEEK, ANALYTICS_CATEGORY.VIDEO_PLAYER, { title: videoLabel, current_time: currentTime })
        }
        onVolumeChange={(volumeChange: MediaVolumeChange) =>
          trackEvent(GA_EVENTS.VIDEO_VOLUME_CHANGE, ANALYTICS_CATEGORY.VIDEO_PLAYER, {
            title: videoLabel,
            volume: volumeChange.volume,
            muted: volumeChange.muted,
          })
        }
        onFullscreenChange={(fullscreen: boolean) =>
          trackEvent(GA_EVENTS.VIDEO_FULLSCREEN_CHANGE, ANALYTICS_CATEGORY.VIDEO_PLAYER, { title: videoLabel, fullscreen })
        }
        onRateChange={(playbackRate: number) =>
          trackEvent(GA_EVENTS.VIDEO_PLAYBACK_RATE_CHANGE, ANALYTICS_CATEGORY.VIDEO_PLAYER, {
            title: videoLabel,
            playback_rate: playbackRate,
          })
        }
        onPlayFail={(error: Error) =>
          trackEvent(GA_EVENTS.VIDEO_PLAY_ERROR, ANALYTICS_CATEGORY.VIDEO_PLAYER, {
            title: videoLabel,
            code: error.name === "NetworkError" ? "network" : "unknown",
          })
        }
      >
        <MediaProvider>
          <Poster
            className="vds-poster"
            src={posterSrc}
            alt={posterAlt}
            onError={isGrant(posterSrc) ? onGrantError : undefined}
          />
          {captionsFile &&
            (isGrant(captionsFile) ? (
              <GrantCaptions key={captionsFile} src={captionsFile} onError={onGrantError} />
            ) : (
              <Track
                src={captionsFile}
                kind="subtitles"
                label="English"
                language="en"
                type={captionsFile.split(/[?#]/)[0].toLowerCase().endsWith(".srt") ? "srt" : "vtt"}
                default
              />
            ))}
        </MediaProvider>

        {isPaused && (
          <PlayButton className="vds-main-play-button">
            <PlayCircleIcon className="play-icon" />
          </PlayButton>
        )}

        {/* Layouts */}
        <DefaultVideoLayout icons={defaultLayoutIcons} />
      </MediaPlayer>
    </div>
  );
};

export default VideoPlayer;
