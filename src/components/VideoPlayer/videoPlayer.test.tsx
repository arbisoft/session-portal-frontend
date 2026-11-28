import React, { forwardRef, useImperativeHandle, HTMLAttributes } from "react";

import { sendGTMEvent } from "@next/third-parties/google";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import * as vidstackModuleOriginal from "@vidstack/react";

import { ANALYTICS_CATEGORY, GA_EVENTS } from "@/utils/analytics";

import { VideoPlayerProps } from "./types";
import VideoPlayer from "./videoPlayer";

jest.mock("@next/third-parties/google", () => ({
  sendGTMEvent: jest.fn(),
}));

jest.mock("next/dynamic", () => () => {
  const MockedComponent = (props: Record<string, unknown>) => {
    return <div {...props} />;
  };
  MockedComponent.displayName = "MockedDynamicComponent";
  return MockedComponent;
});

jest.mock("@mui/icons-material/PlayCircle", () => {
  const MockPlayCircleIcon = (props: Record<string, unknown>) => {
    return <div data-testid="play-circle-icon" {...props} />;
  };
  MockPlayCircleIcon.displayName = "MockPlayCircleIcon";
  return MockPlayCircleIcon;
});

jest.mock("@vidstack/react", () => {
  const mockSubscribe = jest.fn();
  let capturedMediaPlayerProps: Record<string, unknown> = {};

  const mockMediaPlayerInstance = {
    subscribe: mockSubscribe,
    play: jest.fn(),
    pause: jest.fn(),
    currentTime: 0,
    duration: 100,
    paused: true,
    ended: false,
    canPlay: true,
    error: null,
  };

  const MockedMediaPlayer = forwardRef<
    unknown,
    HTMLAttributes<HTMLDivElement> & {
      children?: React.ReactNode;
      className?: string;
      src?: string | { src: string; type: string };
      title?: string;
    }
  >(({ children, className, src, title, ...props }, ref) => {
    useImperativeHandle(ref, () => mockMediaPlayerInstance);
    capturedMediaPlayerProps = props;

    return (
      <div
        data-testid="media-player"
        className={className}
        data-src={src && typeof src === "object" ? src.src : src}
        data-type={src && typeof src === "object" ? src.type : undefined}
        data-title={title}
      >
        {children}
      </div>
    );
  });

  MockedMediaPlayer.displayName = "MockedMediaPlayer";

  return {
    MediaPlayer: MockedMediaPlayer,
    MediaProvider: ({ children }: { children: React.ReactNode }) => <div data-testid="media-provider">{children}</div>,
    Poster: ({ src, alt, className }: { src?: string; alt?: string; className?: string }) => (
      <img data-testid="poster" src={src || ""} alt={alt || ""} className={className} />
    ),
    PlayButton: ({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) => (
      <button data-testid="play-button" className={className} onClick={onClick}>
        {children}
      </button>
    ),
    Track: ({ src, type, kind, language }: { src?: string; type?: string; kind?: string; language?: string }) => (
      <div data-testid="caption-track" data-src={src} data-type={type} data-kind={kind} data-language={language} />
    ),
    __mockSubscribe: mockSubscribe,
    __mockMediaPlayerInstance: mockMediaPlayerInstance,
    __getMediaPlayerProps: () => capturedMediaPlayerProps,
  };
});

jest.mock("@vidstack/react/player/layouts/default", () => ({
  DefaultVideoLayout: ({ icons, noModal }: { icons: unknown; noModal?: boolean }) => (
    <div data-testid="default-video-layout" data-icons={JSON.stringify(icons)} data-no-modal={String(!!noModal)} />
  ),
  defaultLayoutIcons: { play: "play-icon", pause: "pause-icon" },
}));

jest.mock("@vidstack/react/player/styles/default/theme.css", () => ({}));
jest.mock("@vidstack/react/player/styles/default/layouts/video.css", () => ({}));
jest.mock("./styles.css", () => ({}));

global.IntersectionObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  disconnect: jest.fn(),
  unobserve: jest.fn(),
}));

global.ResizeObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  disconnect: jest.fn(),
  unobserve: jest.fn(),
}));

// Mock HTMLMediaElement methods
Object.defineProperty(HTMLMediaElement.prototype, "play", {
  writable: true,
  value: jest.fn().mockImplementation(() => Promise.resolve()),
});

Object.defineProperty(HTMLMediaElement.prototype, "pause", {
  writable: true,
  value: jest.fn(),
});

Object.defineProperty(HTMLMediaElement.prototype, "load", {
  writable: true,
  value: jest.fn(),
});

describe("VideoPlayer", () => {
  const defaultProps: VideoPlayerProps = {
    videoSrc: "https://example.com/video.mp4",
    title: "Test Video",
    posterSrc: "https://example.com/poster.jpg",
    posterAlt: "Test Poster",
  };

  const vidstackModule = jest.mocked(
    vidstackModuleOriginal as typeof vidstackModuleOriginal & {
      __mockSubscribe: jest.Mock;
      __getMediaPlayerProps: () => Record<string, unknown>;
    }
  );

  const { __mockSubscribe: mockSubscribe, __getMediaPlayerProps: getMediaPlayerProps } = jest.mocked(vidstackModule);

  beforeEach(() => {
    jest.clearAllMocks();

    mockSubscribe.mockReturnValue(() => {});
  });

  // Emulates vidstack reporting a state change through the player's own subscription.
  const emitPlayerState = (state: { paused: boolean; ended?: boolean }) => {
    const callback = mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1][0];
    act(() => callback({ ended: false, ...state }));
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("Rendering", () => {
    it("should render the video player with default props", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(screen.getByTestId("media-player")).toBeInTheDocument();
      expect(screen.getByTestId("media-provider")).toBeInTheDocument();
      expect(screen.getByTestId("poster")).toBeInTheDocument();
      expect(screen.getByTestId("default-video-layout")).toBeInTheDocument();
    });

    it("should render with custom dimensions", () => {
      render(<VideoPlayer {...defaultProps} width="100%" height="500px" />);

      const container = screen.getByTestId("media-player").parentElement;
      expect(container).toHaveStyle({
        width: "100%",
        height: "500px",
      });
    });

    it("should render with custom className", () => {
      render(<VideoPlayer {...defaultProps} className="custom-player" />);

      const mediaPlayer = screen.getByTestId("media-player");
      expect(mediaPlayer).toHaveClass("player custom-player");
    });

    it("should render poster with correct src and alt", () => {
      render(<VideoPlayer {...defaultProps} />);

      const poster = screen.getByTestId("poster");
      expect(poster).toHaveAttribute("src", "https://example.com/poster.jpg");
      expect(poster).toHaveAttribute("alt", "Test Poster");
    });

    it("should render video with correct src and title", () => {
      render(<VideoPlayer {...defaultProps} />);

      const mediaPlayer = screen.getByTestId("media-player");
      expect(mediaPlayer).toHaveAttribute("data-src", "https://example.com/video.mp4");
      expect(mediaPlayer).toHaveAttribute("data-title", "Test Video");
    });

    it("should pass an explicit MIME type so extension-less stream URLs are recognised", () => {
      render(<VideoPlayer {...defaultProps} videoSrc="/bff/video/my-video" />);

      const mediaPlayer = screen.getByTestId("media-player");
      expect(mediaPlayer).toHaveAttribute("data-src", "/bff/video/my-video");
      expect(mediaPlayer).toHaveAttribute("data-type", "video/mp4");
    });

    it("should use the provided video type instead of the default", () => {
      render(<VideoPlayer {...defaultProps} videoType="video/webm" />);

      expect(screen.getByTestId("media-player")).toHaveAttribute("data-type", "video/webm");
    });

    it.each([
      ["video/ogg", "video/ogg"],
      ["video/x-msvideo", "video/avi"],
      ["video/quicktime", "video/mp4"],
      ["", "video/mp4"],
    ])("should declare %s as %s", (reported, declared) => {
      render(<VideoPlayer {...defaultProps} videoType={reported} />);

      expect(screen.getByTestId("media-player")).toHaveAttribute("data-type", declared);
    });
  });

  describe("Play/Pause Functionality", () => {
    it("should show play button when video is paused", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(screen.getByTestId("play-button")).toBeInTheDocument();
      expect(screen.getByTestId("play-circle-icon")).toBeInTheDocument();
    });

    it("should hide play button when video is playing", () => {
      render(<VideoPlayer {...defaultProps} />);
      emitPlayerState({ paused: false });

      expect(screen.queryByTestId("play-button")).not.toBeInTheDocument();
    });

    it("should handle play button click", () => {
      render(<VideoPlayer {...defaultProps} />);

      const playButton = screen.getByTestId("play-button");
      fireEvent.click(playButton);

      expect(playButton).toBeInTheDocument();
    });
  });

  describe("Video State Management", () => {
    it("should subscribe to media state changes on mount", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(mockSubscribe).toHaveBeenCalledWith(expect.any(Function));
    });

    it("should call onVideoEnded when video ends", async () => {
      const onVideoEnded = jest.fn();

      render(<VideoPlayer {...defaultProps} onVideoEnded={onVideoEnded} />);

      const subscribeCallback = mockSubscribe.mock.calls[0][0];
      subscribeCallback({ ended: true, paused: true });

      expect(onVideoEnded).toHaveBeenCalledTimes(1);
    });

    it("should not call onVideoEnded when video has not ended", () => {
      const onVideoEnded = jest.fn();

      render(<VideoPlayer {...defaultProps} onVideoEnded={onVideoEnded} />);

      const subscribeCallback = mockSubscribe.mock.calls[0][0];
      subscribeCallback({ ended: false, paused: true });

      expect(onVideoEnded).not.toHaveBeenCalled();
    });

    it("should not call onVideoEnded when callback is not provided", () => {
      render(<VideoPlayer {...defaultProps} />);

      const subscribeCallback = mockSubscribe.mock.calls[0][0];

      expect(() => subscribeCallback({ ended: true, paused: true })).not.toThrow();
    });
  });

  describe("Props Handling", () => {
    it("should apply crossOrigin prop correctly", () => {
      render(<VideoPlayer {...defaultProps} crossOrigin={true} />);

      const mediaPlayer = screen.getByTestId("media-player");
      expect(mediaPlayer).toHaveAttribute("data-src", "https://example.com/video.mp4");
    });

    it("should use default width when not provided", () => {
      render(<VideoPlayer {...defaultProps} />);

      const container = screen.getByTestId("media-player").parentElement;
      expect(container).toHaveStyle({ width: "70%" });
    });

    it("should auto-hide controls after 3000ms of inactivity by default", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(getMediaPlayerProps().controlsDelay).toBe(3000);
    });

    it("should listen for keyboard shortcuts on the document by default so arrow keys seek from anywhere on the page", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(getMediaPlayerProps().keyTarget).toBe("document");
    });

    it("should allow scoping keyboard shortcuts to the player", () => {
      render(<VideoPlayer {...defaultProps} keyTarget="player" />);

      expect(getMediaPlayerProps().keyTarget).toBe("player");
    });

    it("should pass a custom controlsDelay to the media player", () => {
      render(<VideoPlayer {...defaultProps} controlsDelay={5000} />);

      expect(getMediaPlayerProps().controlsDelay).toBe(5000);
    });

    it("should handle missing poster props gracefully", () => {
      const propsWithoutPoster = {
        ...defaultProps,
        posterSrc: "",
        posterAlt: "",
      };

      render(<VideoPlayer {...propsWithoutPoster} />);

      const poster = screen.getByTestId("poster");
      expect(poster.getAttribute("src")).toBeNull();
      expect(poster).toHaveAttribute("alt", "");
    });
  });

  describe("Player state subscription", () => {
    it("should update play button visibility as the player reports play and pause", () => {
      render(<VideoPlayer {...defaultProps} />);
      expect(screen.getByTestId("play-button")).toBeInTheDocument();

      emitPlayerState({ paused: false });
      expect(screen.queryByTestId("play-button")).not.toBeInTheDocument();

      emitPlayerState({ paused: true });
      expect(screen.getByTestId("play-button")).toBeInTheDocument();
    });
  });

  describe("Component Lifecycle", () => {
    it("should clean up subscription on unmount", () => {
      const unsubscribe = jest.fn();
      mockSubscribe.mockReturnValue(unsubscribe);

      const { unmount } = render(<VideoPlayer {...defaultProps} />);

      unmount();

      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it("should update subscription when onVideoEnded prop changes", () => {
      const onVideoEnded1 = jest.fn();
      const onVideoEnded2 = jest.fn();

      const { rerender } = render(<VideoPlayer {...defaultProps} onVideoEnded={onVideoEnded1} />);

      expect(mockSubscribe).toHaveBeenCalledTimes(1);

      rerender(<VideoPlayer {...defaultProps} onVideoEnded={onVideoEnded2} />);

      expect(mockSubscribe).toHaveBeenCalledTimes(2);
    });
  });

  describe("Error Handling", () => {
    it("should handle missing video source gracefully", () => {
      const propsWithoutSrc = {
        ...defaultProps,
        videoSrc: "",
      };

      expect(() => render(<VideoPlayer {...propsWithoutSrc} />)).not.toThrow();
    });

    it("should handle component errors gracefully", () => {
      const consoleSpy = jest.spyOn(console, "error").mockImplementation();
      const invalidProps = {
        ...defaultProps,
        videoSrc: null as unknown as string,
      };

      expect(() => render(<VideoPlayer {...invalidProps} />)).not.toThrow();

      consoleSpy.mockRestore();
    });
  });

  describe("Accessibility", () => {
    it("should include proper attributes for accessibility", () => {
      render(<VideoPlayer {...defaultProps} />);

      const mediaPlayer = screen.getByTestId("media-player");
      expect(mediaPlayer).toHaveAttribute("data-title", "Test Video");

      const poster = screen.getByTestId("poster");
      expect(poster).toHaveAttribute("alt", "Test Poster");
    });

    it("should provide accessible play button", () => {
      render(<VideoPlayer {...defaultProps} />);

      const playButton = screen.getByTestId("play-button");
      expect(playButton).toBeInTheDocument();
      expect(playButton.tagName).toBe("BUTTON");
    });
  });

  describe("Settings menu", () => {
    it("should keep menus inside the player instead of a modal sheet on small layouts", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(screen.getByTestId("default-video-layout")).toHaveAttribute("data-no-modal", "true");
    });

    describe("Escape key", () => {
      const renderWithMenu = (isMenuOpen: boolean) => {
        const menuKeyDown = jest.fn();
        const { container } = render(
          <>
            <div id="media-menu-1" data-testid="menu-items" onKeyDown={menuKeyDown} />
            <VideoPlayer {...defaultProps} />
          </>
        );
        const wrapper = container.lastElementChild as HTMLElement;
        const trigger = document.createElement("button");
        trigger.className = "vds-menu-button";
        trigger.setAttribute("aria-expanded", String(isMenuOpen));
        trigger.setAttribute("aria-controls", "media-menu-1");
        wrapper.appendChild(trigger);
        return { menuKeyDown, trigger };
      };

      it("should forward Escape to the open menu when focus is still on its trigger", () => {
        const { menuKeyDown, trigger } = renderWithMenu(true);

        fireEvent.keyDown(trigger, { key: "Escape" });

        expect(menuKeyDown).toHaveBeenCalledTimes(1);
        expect(menuKeyDown.mock.calls[0][0].key).toBe("Escape");
      });

      it("should ignore Escape when no menu is open", () => {
        const { menuKeyDown, trigger } = renderWithMenu(false);

        fireEvent.keyDown(trigger, { key: "Escape" });

        expect(menuKeyDown).not.toHaveBeenCalled();
      });

      it("should ignore other keys", () => {
        const { menuKeyDown, trigger } = renderWithMenu(true);

        fireEvent.keyDown(trigger, { key: "Enter" });

        expect(menuKeyDown).not.toHaveBeenCalled();
      });
    });
  });

  describe("Analytics tracking", () => {
    it("should track video_play on play", () => {
      render(<VideoPlayer {...defaultProps} />);
      (getMediaPlayerProps().onPlay as VoidFunction)();

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_PLAY,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
      });
    });

    it("should track video_pause on pause", () => {
      render(<VideoPlayer {...defaultProps} />);
      (getMediaPlayerProps().onPause as VoidFunction)();

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_PAUSE,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
      });
    });

    it("should track video_seek with the seeked time on seeked", () => {
      render(<VideoPlayer {...defaultProps} />);
      (getMediaPlayerProps().onSeeked as (time: number) => void)(42);

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_SEEK,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
        current_time: 42,
      });
    });

    it("should track video_volume_change with volume and muted state", () => {
      render(<VideoPlayer {...defaultProps} />);
      (getMediaPlayerProps().onVolumeChange as (change: { volume: number; muted: boolean }) => void)({
        volume: 0.5,
        muted: false,
      });

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_VOLUME_CHANGE,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
        volume: 0.5,
        muted: false,
      });
    });

    it("should track video_fullscreen_change with the fullscreen state", () => {
      render(<VideoPlayer {...defaultProps} />);
      (getMediaPlayerProps().onFullscreenChange as (fullscreen: boolean) => void)(true);

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_FULLSCREEN_CHANGE,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
        fullscreen: true,
      });
    });

    it("should track video_playback_rate_change with the new rate", () => {
      render(<VideoPlayer {...defaultProps} />);
      (getMediaPlayerProps().onRateChange as (rate: number) => void)(1.5);

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_PLAYBACK_RATE_CHANGE,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
        playback_rate: 1.5,
      });
    });

    it("should track video_play_error with the error message on play failure", () => {
      render(<VideoPlayer {...defaultProps} />);
      (getMediaPlayerProps().onPlayFail as (error: Error) => void)(new Error("playback failed"));

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_PLAY_ERROR,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
        message: "playback failed",
      });
    });

    it("should track video_complete when the video ends", () => {
      render(<VideoPlayer {...defaultProps} />);
      const subscribeCallback = mockSubscribe.mock.calls[0][0];
      subscribeCallback({ ended: true, paused: true });

      expect(sendGTMEvent).toHaveBeenCalledWith({
        event: GA_EVENTS.VIDEO_COMPLETE,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
      });
    });

    it("should fall back to posterAlt for the tracked title when title is empty", () => {
      render(<VideoPlayer {...defaultProps} title="" />);
      (getMediaPlayerProps().onPlay as VoidFunction)();

      expect(sendGTMEvent).toHaveBeenCalledWith(expect.objectContaining({ title: "Test Poster" }));
    });
  });

  describe("Captions", () => {
    it("should not render a caption track when captionsFile is not provided", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(screen.queryByTestId("caption-track")).not.toBeInTheDocument();
    });

    it("should render a vtt subtitles track for a vtt captions file", () => {
      render(<VideoPlayer {...defaultProps} captionsFile="https://example.com/captions.vtt" />);

      const track = screen.getByTestId("caption-track");
      expect(track).toHaveAttribute("data-src", "https://example.com/captions.vtt");
      expect(track).toHaveAttribute("data-type", "vtt");
      expect(track).toHaveAttribute("data-kind", "subtitles");
    });

    it("should render an srt track for an srt captions file, ignoring the query string", () => {
      render(<VideoPlayer {...defaultProps} captionsFile="https://example.com/captions.SRT?token=abc" />);

      expect(screen.getByTestId("caption-track")).toHaveAttribute("data-type", "srt");
    });
  });

  describe("Watch threshold", () => {
    type WatchState = { currentTime?: number; playing?: boolean; seeking?: boolean };

    // The watch-time subscription is the last one the player creates when onWatchThreshold is passed.
    const emitWatch = (state: WatchState) => {
      const callback = mockSubscribe.mock.calls.at(-1)![0];
      act(() => callback({ currentTime: 0, playing: true, seeking: false, ...state }));
    };

    // Plays from `from` to `to` seconds of video in the quarter-second steps vidstack's time updates arrive in.
    const play = (from: number, to: number) => {
      for (let time = from; time <= to; time += 0.25) {
        emitWatch({ currentTime: time });
      }
    };

    const renderWatched = (props: Partial<VideoPlayerProps> = {}) => {
      const onWatchThreshold = jest.fn();
      render(<VideoPlayer {...defaultProps} onWatchThreshold={onWatchThreshold} watchThresholdSeconds={5} {...props} />);
      return onWatchThreshold;
    };

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should call onWatchThreshold once after the default threshold of played video", () => {
      const onWatchThreshold = renderWatched({ watchThresholdSeconds: undefined });

      play(0, 29.5);
      expect(onWatchThreshold).not.toHaveBeenCalled();

      play(29.75, 90);
      expect(onWatchThreshold).toHaveBeenCalledTimes(1);
    });

    it("should track video_watch_threshold once when the threshold is reached", () => {
      renderWatched();

      play(0, 4.75);
      expect(sendGTMEvent).not.toHaveBeenCalledWith(expect.objectContaining({ event: GA_EVENTS.VIDEO_WATCH_THRESHOLD }));

      play(5, 20);

      const thresholdCalls = (sendGTMEvent as jest.Mock).mock.calls.filter(
        ([payload]) => payload.event === GA_EVENTS.VIDEO_WATCH_THRESHOLD
      );
      expect(thresholdCalls).toHaveLength(1);
      expect(thresholdCalls[0][0]).toEqual({
        event: GA_EVENTS.VIDEO_WATCH_THRESHOLD,
        event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER,
        title: "Test Video",
        threshold_seconds: 5,
      });
    });

    it("should not count time while the video is paused", () => {
      const onWatchThreshold = renderWatched();

      emitWatch({ playing: false, currentTime: 0 });
      act(() => {
        jest.advanceTimersByTime(60_000);
      });

      expect(onWatchThreshold).not.toHaveBeenCalled();
    });

    it("should not count time while the video is buffering, and resume from the played total", () => {
      const onWatchThreshold = renderWatched();

      play(0, 3);
      // vidstack clears `playing` while it waits for data, even though the video is not paused.
      emitWatch({ playing: false, currentTime: 3 });
      act(() => {
        jest.advanceTimersByTime(60_000);
      });
      expect(onWatchThreshold).not.toHaveBeenCalled();

      play(3, 4.75);
      expect(onWatchThreshold).not.toHaveBeenCalled();

      emitWatch({ currentTime: 5 });
      expect(onWatchThreshold).toHaveBeenCalledTimes(1);
    });

    it("should count video time, so faster playback reaches the threshold after the same amount of video", () => {
      const onWatchThreshold = renderWatched();

      // At 2x, each quarter-second update moves the video on by half a second.
      for (let time = 0; time <= 4.5; time += 0.5) emitWatch({ currentTime: time });
      expect(onWatchThreshold).not.toHaveBeenCalled();

      emitWatch({ currentTime: 5 });
      expect(onWatchThreshold).toHaveBeenCalledTimes(1);
    });

    it("should not count a seek as watched time", () => {
      const onWatchThreshold = renderWatched();

      play(0, 2);
      emitWatch({ seeking: true, currentTime: 60 });
      play(60, 62.75);
      expect(onWatchThreshold).not.toHaveBeenCalled();

      emitWatch({ currentTime: 63 });
      expect(onWatchThreshold).toHaveBeenCalledTimes(1);
    });

    it("should ignore a time jump that arrives without a seeking state", () => {
      const onWatchThreshold = renderWatched();

      play(0, 2);
      emitWatch({ currentTime: 40 });
      expect(onWatchThreshold).not.toHaveBeenCalled();

      play(40, 42.75);
      expect(onWatchThreshold).not.toHaveBeenCalled();

      emitWatch({ currentTime: 43 });
      expect(onWatchThreshold).toHaveBeenCalledTimes(1);
    });

    it("should keep adding up watched time across a replay on the same page", () => {
      const onWatchThreshold = renderWatched();

      play(0, 3);
      emitWatch({ playing: false, currentTime: 3 });

      play(0, 1.75);
      expect(onWatchThreshold).not.toHaveBeenCalled();

      emitWatch({ currentTime: 2 });
      expect(onWatchThreshold).toHaveBeenCalledTimes(1);
    });

    it("should not subscribe to watch time when onWatchThreshold is not provided", () => {
      render(<VideoPlayer {...defaultProps} />);

      expect(mockSubscribe).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe("TypeScript Type Safety", () => {
    it("should accept all valid VideoPlayerProps", () => {
      const validProps: VideoPlayerProps = {
        videoSrc: "test.mp4",
        title: "Test Video",
        posterSrc: "poster.jpg",
        posterAlt: "Test Poster",
        className: "custom-class",
        width: "100%",
        height: "400px",
        crossOrigin: true,
        playsInline: true,
        onVideoEnded: jest.fn(),
      };

      expect(() => render(<VideoPlayer {...validProps} />)).not.toThrow();
    });

    it("should work with minimal required props", () => {
      const minimalProps: VideoPlayerProps = {
        videoSrc: "test.mp4",
        title: "Test Video",
        posterSrc: "poster.jpg",
        posterAlt: "Poster",
      };

      expect(() => render(<VideoPlayer {...minimalProps} />)).not.toThrow();
    });
  });
  describe("loading and failure feedback", () => {
    const emit = (state: Record<string, unknown>) => {
      const subscribeCallback = mockSubscribe.mock.calls.at(-1)![0];
      act(() => subscribeCallback({ ended: false, paused: true, ...state }));
    };

    beforeEach(() => {
      jest.useFakeTimers();
      mockSubscribe.mockClear();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("should show a spinner instead of the play button while a requested video loads", () => {
      render(<VideoPlayer {...defaultProps} />);

      emit({ paused: false, canPlay: false });

      expect(screen.getByRole("status")).toBeInTheDocument();
      expect(screen.queryByTestId("play-button")).not.toBeInTheDocument();
    });

    it("should hide the spinner once the video can play", () => {
      render(<VideoPlayer {...defaultProps} />);

      emit({ paused: false, canPlay: false });
      emit({ paused: false, canPlay: true });

      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("should show an error with a retry button when the media reports an error", () => {
      render(<VideoPlayer {...defaultProps} />);

      emit({ paused: true, canPlay: false, error: { code: 4, message: "unsupported" } });

      expect(screen.getByRole("alert")).toHaveTextContent("This video could not be loaded.");
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    });

    it("should report a stall when loading takes too long without an error", () => {
      render(<VideoPlayer {...defaultProps} />);

      emit({ paused: false, canPlay: false });
      act(() => {
        jest.advanceTimersByTime(20000);
      });

      expect(screen.getByRole("alert")).toHaveTextContent("The video is taking too long to load.");
      expect(sendGTMEvent).toHaveBeenCalledWith(
        expect.objectContaining({ event: GA_EVENTS.VIDEO_PLAY_ERROR, event_category: ANALYTICS_CATEGORY.VIDEO_PLAYER })
      );
    });

    it("should remount the player and start playback when retry is clicked", () => {
      render(<VideoPlayer {...defaultProps} />);
      emit({ paused: true, canPlay: false, error: { code: 4, message: "unsupported" } });
      const subscriptions = mockSubscribe.mock.calls.length;

      fireEvent.click(screen.getByRole("button", { name: "Retry" }));

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(mockSubscribe.mock.calls.length).toBeGreaterThan(subscriptions);
      expect(getMediaPlayerProps().autoPlay).toBe(true);
    });
  });
});
