import { sendGTMEvent } from "@next/third-parties/google";

export const ANALYTICS_CATEGORY = {
  AUTH: "auth",
  NAVIGATION: "navigation",
  SIDEBAR: "sidebar",
  VIDEOS_LISTING: "videos_listing",
  SEARCH: "search",
  VIDEO_CARD: "video_card",
  VIDEO_PLAYER: "video_player",
  RECOMMENDATIONS: "recommendations",
  UPLOAD_VIDEO: "upload_video",
} as const;

type AnalyticsCategory = (typeof ANALYTICS_CATEGORY)[keyof typeof ANALYTICS_CATEGORY];

export type AnalyticsEventParams = Record<string, string | number | boolean | undefined>;

export const GA_EVENTS = {
  LOGIN_CLICK: "login_click",
  LOGIN_SUCCESS: "login",
  LOGIN_FAILED: "login_failed",
  LOGOUT: "logout",
  NAV_LOGO_CLICK: "nav_logo_click",
  NAV_DRAWER_TOGGLE: "nav_drawer_toggle",
  NAV_UPLOAD_VIDEO_CLICK: "nav_upload_video_click",
  THEME_TOGGLE: "theme_toggle",
  SIDEBAR_PLAYLIST_SELECT: "sidebar_playlist_select",
  TAG_SELECT: "tag_select",
  VIDEO_SORT_CHANGE: "video_sort_change",
  VIDEO_FILTER_YEAR: "video_filter_year",
  VIDEO_FILTER_CLEAR: "video_filter_clear",
  VIDEO_FILTER_REMOVE: "video_filter_remove",
  VIDEOS_RETRY_CLICK: "videos_retry_click",
  VIDEOS_LOAD_MORE: "videos_load_more",
  SEARCH_SUBMIT: "search_submit",
  SEARCH_CLEAR: "search_clear",
  SEARCH_RESULTS_VIEW: "search_results_view",
  SEARCH_LOAD_MORE: "search_load_more",
  VIDEO_CARD_CLICK: "video_card_click",
  VIDEO_PLAY: "video_play",
  VIDEO_PAUSE: "video_pause",
  VIDEO_SEEK: "video_seek",
  VIDEO_VOLUME_CHANGE: "video_volume_change",
  VIDEO_FULLSCREEN_CHANGE: "video_fullscreen_change",
  VIDEO_PLAYBACK_RATE_CHANGE: "video_playback_rate_change",
  VIDEO_COMPLETE: "video_complete",
  VIDEO_WATCH_THRESHOLD: "video_watch_threshold",
  VIDEO_PLAY_ERROR: "video_play_error",
  RECOMMENDATIONS_LOAD_MORE: "recommendations_load_more",
  FEATURED_SLIDER_NAVIGATE: "featured_slider_navigate",
  PRESENTER_LINK_CLICK: "presenter_link_click",
  VIDEO_DESCRIPTION_TOGGLE: "video_description_toggle",
  VIDEO_VIEW_COUNTED: "video_view_counted",
  VIDEO_VIEW_COUNT_FAILED: "video_view_count_failed",
  VIDEO_DETAIL_RETRY_CLICK: "video_detail_retry_click",
  UPLOAD_FILE_SELECTED: "upload_file_selected",
  UPLOAD_FILE_REJECTED: "upload_file_rejected",
  UPLOAD_VIDEO_STARTED: "upload_video_started",
  UPLOAD_VIDEO_PAUSED: "upload_video_paused",
  UPLOAD_VIDEO_RESUMED: "upload_video_resumed",
  UPLOAD_VIDEO_CANCELLED: "upload_video_cancelled",
  UPLOAD_VIDEO_INTERRUPTED: "upload_video_interrupted",
  UPLOAD_VIDEO_RECOVERED: "upload_video_recovered",
  UPLOAD_PENDING_DISCARDED: "upload_pending_discarded",
  UPLOAD_UNFINISHED_CONTINUE_CLICK: "upload_unfinished_continue_click",
  UPLOAD_UNFINISHED_WRONG_FILE: "upload_unfinished_wrong_file",
  UPLOAD_UNFINISHED_DELETE_FAILED: "upload_unfinished_delete_failed",
  UPLOAD_CONFIRM_DECLINED: "upload_confirm_declined",
  UPLOAD_CHOOSE_ANOTHER_CLICK: "upload_choose_another_click",
  UPLOAD_MULTI_FILE_DROPPED: "upload_multi_file_dropped",
  UPLOAD_LEAVE_GUARD: "upload_leave_guard",
  UPLOAD_VIDEO_COMPLETED: "upload_video_completed",
  UPLOAD_VIDEO_FAILED: "upload_video_failed",
  UPLOAD_THUMBNAIL_SELECT: "upload_thumbnail_select",
  UPLOAD_THUMBNAIL_REJECTED: "upload_thumbnail_rejected",
  UPLOAD_THUMBNAIL_WARNING: "upload_thumbnail_warning",
  UPLOAD_DRAFT_RESTORED: "upload_draft_restored",
  UPLOAD_PUBLISH_SUBMIT: "upload_publish_submit",
  UPLOAD_PUBLISH_SUCCESS: "upload_publish_success",
  UPLOAD_PUBLISH_FAILED: "upload_publish_failed",
  UPLOAD_PUBLISH_QUEUE_CANCELLED: "upload_publish_queue_cancelled",
} as const;

export const trackEvent = (event: string, category: AnalyticsCategory, params?: AnalyticsEventParams): void => {
  /* c8 ignore next -- SSR guard; exercised in analytics.test.ts but v8 merges its branch coverage unreliably */
  if (typeof window === "undefined") return;
  sendGTMEvent({ event, event_category: category, ...params });
};
