export interface Playback {
  event_id: number;
  video_id: number;
  media_version: number;
  duration_s: number;
  resume_position_s?: number;
  revision?: number;
  origin_platform?: "web" | "ios" | "android";
  server_received_at?: string;
}

export interface WatchPosition {
  position_s: number;
  completed: boolean;
}

export interface ProgressMutation extends WatchPosition {
  asset_id: number;
  media_version: number;
  duration_s: number;
  play_session_id: string;
  sequence: number;
  mutation_id: string;
  base_revision: number;
  origin_platform: "web";
  restart: boolean;
}

export interface ProgressRecord extends WatchPosition {
  revision: number;
  asset_id: number;
  media_version: number;
  mutation_id: string;
}
