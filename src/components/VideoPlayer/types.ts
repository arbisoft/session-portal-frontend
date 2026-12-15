import { MediaCrossOrigin } from "@vidstack/react";

import type { Playback } from "@/models/Events/progress";
import type { SaveProgress } from "@/services/watchProgress";

export interface VideoPlayerProps {
  playback?: Playback;
  saveProgress?: SaveProgress;
  captionsFile?: string;
  onGrantError?: VoidFunction;
  videoType?: string;
  className?: string;
  crossOrigin?: true | MediaCrossOrigin | null;
  height?: string;
  onWatchThreshold?: VoidFunction;
  onVideoEnded?: VoidFunction;
  playsInline?: boolean;
  posterAlt: string;
  posterSrc: string;
  title: string;
  videoSrc: string;
  width?: string;
}
