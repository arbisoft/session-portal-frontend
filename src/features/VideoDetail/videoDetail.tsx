"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { skipToken } from "@reduxjs/toolkit/query";
import { format } from "date-fns";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Virtuoso } from "react-virtuoso";

import MainLayoutContainer from "@/components/containers/MainLayoutContainer";
import ReadMore from "@/components/ReadMore";
import VideoPlayer from "@/components/VideoPlayer";
import { DEFAULT_THUMBNAIL, WATCH_PROGRESS_ENABLED } from "@/constants/constants";
import EventVideoCard from "@/features/EventVideoCard";
import useNavigation from "@/hooks/useNavigation";
import {
  useEventDetailQuery,
  useIncrementViewCountMutation,
  useRecommendationQuery,
  usePlaybackQuery,
  useSaveProgressMutation,
} from "@/redux/events/apiSlice";
import type { SaveProgress } from "@/services/watchProgress";
import { ANALYTICS_CATEGORY, GA_EVENTS, trackEvent } from "@/utils/analytics";
import { getVideoStreamUrl, mediaUrl, validSlug } from "@/utils/media";
import { fullName, transformVideoToCardData } from "@/utils/utils";

import SkeletonLoader from "./skeletonLoader";
import { StyledDetailSection, StyledNotesSection, StyledTitleSection, TagsContainer } from "./styled";

const VideoDetail = () => {
  const { videoId } = useParams<{ videoId: string }>();

  const { getPageUrl } = useNavigation();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const {
    currentData: data,
    error,
    refetch,
  } = useEventDetailQuery(validSlug(videoId) ? videoId : skipToken, {
    refetchOnMountOrArgChange: true,
  });
  const slug = data?.event?.slug;
  const canonical = validSlug(slug) && slug === videoId;
  const ambiguous =
    error && "status" in error && error.status === 409 && (error.data as { code?: string })?.code === "ambiguous_slug";
  const { currentData: recommendationsData, isFetching: isRecommendationsFetching } = useRecommendationQuery(
    canonical ? { id: slug, page } : skipToken
  );

  const { currentData: playback, isFetching: loadingPlayback } = usePlaybackQuery(
    canonical && data?.video_file ? slug : skipToken,
    { refetchOnMountOrArgChange: true }
  );
  const [incrementViewCount, view] = useIncrementViewCountMutation();
  const views = view.originalArgs === videoId ? (view.data?.view_count ?? data?.view_count) : data?.view_count;
  const countView = useCallback(async () => {
    const result = await incrementViewCount(videoId);
    if (result.data) {
      trackEvent(GA_EVENTS.VIDEO_VIEW_COUNTED, ANALYTICS_CATEGORY.VIDEO_PLAYER, { view_count: result.data.view_count });
    } else {
      trackEvent(GA_EVENTS.VIDEO_VIEW_COUNT_FAILED, ANALYTICS_CATEGORY.VIDEO_PLAYER);
    }
  }, [incrementViewCount, videoId]);
  const [putProgress] = useSaveProgressMutation();
  const saveProgress = useCallback<SaveProgress>((eventId, body) => putProgress({ eventId, body }).unwrap(), [putProgress]);

  const refreshed = useRef<string | null>(null);
  const refreshGrants = useCallback(() => {
    if (refreshed.current === videoId) return;
    refreshed.current = videoId;
    refetch();
  }, [refetch, videoId]);

  useEffect(() => {
    document.title = `${data?.event?.title ?? ""} - Sessions Portal`;
  }, [data?.event?.title]);

  useEffect(() => {
    if (ambiguous) return;
    if (!validSlug(videoId) || error || (data && !validSlug(slug))) {
      router.replace("/videos");
    } else if (validSlug(slug) && slug !== videoId) {
      router.replace(`/videos/${slug}${window.location.search}${window.location.hash}`);
    }
  }, [ambiguous, data, error, router, slug, videoId]);

  const dataEvent = data?.event;
  const allRecommendations = recommendationsData?.results ?? [];

  const fallback = ambiguous ? (
    <Box role="alert">
      <Typography variant="h5">This link matches more than one session.</Typography>
      <Link href="/videos/results">Search sessions</Link> · <Link href="/videos">Home</Link>
    </Box>
  ) : (
    <SkeletonLoader />
  );

  return (
    <MainLayoutContainer
      isLeftSidebarVisible={false}
      shouldShowDrawer
      rightSidebar={
        <Box pr={1} data-testid="recommendation-card">
          <Virtuoso
            data={allRecommendations}
            useWindowScroll
            itemContent={(_, video) => (
              <EventVideoCard
                data={transformVideoToCardData(video)}
                height="100px"
                slug={video.slug}
                key={`recommendation-${video.id}`}
                variant="related-card"
              />
            )}
            endReached={() => {
              if (!isRecommendationsFetching && recommendationsData?.next) {
                trackEvent(GA_EVENTS.RECOMMENDATIONS_LOAD_MORE, ANALYTICS_CATEGORY.RECOMMENDATIONS, { next_page: page + 1 });
                setPage((prev) => prev + 1);
              }
            }}
            components={{
              Footer: () =>
                isRecommendationsFetching ? (
                  <Box mt={2} sx={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <Skeleton key={idx} variant="rounded" width="100%" height={90} />
                    ))}
                  </Box>
                ) : null,
            }}
          />
        </Box>
      }
    >
      {error || !canonical ? (
        fallback
      ) : (
        <>
          {data?.video_file && !loadingPlayback && (
            <VideoPlayer
              key={slug}
              {...{
                crossOrigin: true,
                playsInline: true,
                width: "100%",
                title: "",
                videoSrc: getVideoStreamUrl(slug),
                playback: playback?.event_id === data.event?.id ? playback : undefined,
                saveProgress: WATCH_PROGRESS_ENABLED ? saveProgress : undefined,
                videoType: data.video_type,
                onWatchThreshold: data.view_count === undefined ? undefined : countView,
                captionsFile: mediaUrl(data.captions_file),
                onGrantError: refreshGrants,
                posterSrc: mediaUrl(data.thumbnail) ?? DEFAULT_THUMBNAIL,
                posterAlt: data?.event?.title ?? "",
              }}
            />
          )}
          <article aria-label={`Session details for ${data?.event?.title}`}>
            <StyledTitleSection>
              <Typography variant="h4" component="h1" tabIndex={0}>
                {data?.event?.title}
              </Typography>
            </StyledTitleSection>
            <StyledDetailSection>
              {views !== undefined && (
                <Typography variant="h6" component="span">
                  {views.toLocaleString("en-US")} {views === 1 ? "view" : "views"}
                </Typography>
              )}
              <Typography color="textSecondary" variant="h6" component="p" tabIndex={0}>
                {dataEvent?.presenters.map(fullName).join(", ")}
              </Typography>
              <Typography color="textSecondary" component="time" dateTime={dataEvent?.event_time} tabIndex={0}>
                {format(dataEvent?.event_time ?? "", "MMM dd, yyyy")}
              </Typography>
            </StyledDetailSection>
            <StyledNotesSection>
              <Typography variant="h5" component="h2" tabIndex={0}>
                Session Details
              </Typography>
              <div className="description">
                <ReadMore text={dataEvent?.description ?? ""} showLessText="Show Less" showMoreText="Show More" />
                {(dataEvent?.tags?.length ?? 0) > 0 && (
                  <TagsContainer>
                    {dataEvent?.tags?.map((tag) => (
                      <Chip
                        component={Link}
                        href={getPageUrl("videos", { tag })}
                        label={`#${tag}`}
                        key={tag}
                        variant="outlined"
                        size="small"
                        data-testid={`sidebar-tags-${tag}`}
                        clickable
                        role="button"
                        onClick={() =>
                          trackEvent(GA_EVENTS.TAG_SELECT, ANALYTICS_CATEGORY.SIDEBAR, { tag, source: "video_detail" })
                        }
                      />
                    ))}
                  </TagsContainer>
                )}
              </div>
            </StyledNotesSection>
          </article>
        </>
      )}
    </MainLayoutContainer>
  );
};

export default VideoDetail;
