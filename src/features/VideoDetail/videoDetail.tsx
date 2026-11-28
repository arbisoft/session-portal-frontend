"use client";

import { Fragment, useCallback, useEffect, useState } from "react";

import ErrorOutlineOutlinedIcon from "@mui/icons-material/ErrorOutlineOutlined";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { skipToken } from "@reduxjs/toolkit/query";
import { format } from "date-fns";
import { useParams } from "next/navigation";
import { Virtuoso } from "react-virtuoso";

import Link from "@/components/AppLink";
import Button from "@/components/Button";
import MainLayoutContainer from "@/components/containers/MainLayoutContainer";
import EmptyState from "@/components/EmptyState";
import ReadMore from "@/components/ReadMore";
import VideoCard from "@/components/VideoCard";
import VideoPlayer from "@/components/VideoPlayer";
import { DEFAULT_THUMBNAIL } from "@/constants/constants";
import useNavigation from "@/hooks/useNavigation";
import { useEventDetailQuery, useIncrementViewCountMutation, useRecommendationQuery } from "@/redux/events/apiSlice";
import { ANALYTICS_CATEGORY, GA_EVENTS, trackEvent } from "@/utils/analytics";
import { fullName, getVideoStreamUrl, transformVideoToCardData } from "@/utils/utils";

import SkeletonLoader from "./skeletonLoader";
import { PresenterLink, StyledDetailSection, StyledNotesSection, StyledTitleSection, TagsContainer } from "./styled";

type RecommendationsContext = { isFetching: boolean };

const RecommendationsFooter = ({ context }: { context?: RecommendationsContext }) =>
  context?.isFetching ? (
    <Box sx={{ mt: 2, display: "flex", flexDirection: "column", gap: "16px" }}>
      {Array.from({ length: 3 }).map((_, idx) => (
        <Skeleton key={idx} variant="rounded" width="100%" height={90} />
      ))}
    </Box>
  ) : null;

const VideoDetail = () => {
  const { videoId } = useParams<{ videoId: string }>();

  const { navigateTo, getPageUrl } = useNavigation();

  const [page, setPage] = useState(1);

  const [incrementViewCount] = useIncrementViewCountMutation();

  const { data: recommendationsData, isFetching: isRecommendationsFetching } = useRecommendationQuery(
    videoId ? { id: videoId, page } : skipToken
  );

  const { data, isFetching, isLoading, isUninitialized, error, refetch } = useEventDetailQuery(videoId ?? skipToken);

  const isDataLoading = isFetching || isLoading || isUninitialized;
  // Only a video that does not exist sends the viewer away. A 401 is left to AuthSession's login redirect, and any
  // other failure (5xx, gateway, network) gets a retry instead of silently losing the link the viewer opened.
  const errorStatus = error && "status" in error ? error.status : undefined;
  const isNotFound = errorStatus === 404;
  const isRetryableError = !!error && !isNotFound && errorStatus !== 401;
  const showRetry = isRetryableError && !isFetching;
  const showSkeleton = !!error || isDataLoading;
  const playableVideoSlug = data?.video_file ? data.event?.slug : undefined;

  useEffect(() => {
    document.title = `${data?.event?.title ?? ""} - Sessions Portal`;
  }, [data?.event?.title]);

  useEffect(() => {
    if (!videoId || isNotFound) {
      navigateTo("videos");
    }
  }, [videoId, isNotFound]);

  const handleWatchThreshold = useCallback(() => {
    incrementViewCount(videoId)
      .unwrap()
      // The mutation writes the new count into this video's cached detail, which re-renders the count below.
      .then((res) => trackEvent(GA_EVENTS.VIDEO_VIEW_COUNTED, ANALYTICS_CATEGORY.VIDEO_PLAYER, { view_count: res.view_count }))
      // Errors are already surfaced by customBaseQuery; a failed view count must not become an unhandled rejection.
      .catch(() => trackEvent(GA_EVENTS.VIDEO_VIEW_COUNT_FAILED, ANALYTICS_CATEGORY.VIDEO_PLAYER));
  }, [videoId, incrementViewCount]);

  const displayedViewCount = data?.view_count;
  const dataEvent = data?.event;
  const presenters = (dataEvent?.presenters ?? [])
    .map((presenter) => ({ id: presenter.user_id, name: fullName(presenter) }))
    .filter(({ name }) => name);
  const allRecommendations = recommendationsData?.results ?? [];

  return (
    <MainLayoutContainer
      isLeftSidebarVisible={false}
      // There is no list on a video page, so sort/filter would only navigate away from the video.
      isFilterVisible={false}
      shouldShowDrawer
      rightSidebar={
        <Box sx={{ pr: 1 }} data-testid="recommendation-card">
          <Virtuoso
            data={allRecommendations}
            useWindowScroll
            itemContent={(_, video) => (
              <VideoCard
                data={transformVideoToCardData(video)}
                height="100px"
                href={`/videos/${video.slug}`}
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
            context={{ isFetching: isRecommendationsFetching }}
            components={{ Footer: RecommendationsFooter }}
          />
        </Box>
      }
    >
      {showRetry && (
        <EmptyState
          heading="Something went wrong"
          text="We couldn't load this video. Please try again."
          icon={<ErrorOutlineOutlinedIcon sx={{ fontSize: 48 }} />}
          ctas={[
            <Button
              variant="contained"
              color="primary"
              onClick={() => {
                trackEvent(GA_EVENTS.VIDEO_DETAIL_RETRY_CLICK, ANALYTICS_CATEGORY.VIDEO_PLAYER, { status: errorStatus });
                refetch();
              }}
              key="retry"
            >
              Retry
            </Button>,
          ]}
        />
      )}
      {!showRetry && showSkeleton && <SkeletonLoader />}
      {!showRetry && !showSkeleton && (
        <>
          {playableVideoSlug && (
            <VideoPlayer
              key={playableVideoSlug}
              {...{
                captionsFile: data?.captions_file,
                crossOrigin: true,
                playsInline: true,
                width: "100%",
                title: "",
                videoSrc: getVideoStreamUrl(playableVideoSlug),
                // Empty (or missing, from an older backend) falls back to the player's MP4 default.
                videoType: data?.video_type || undefined,
                posterSrc: data?.thumbnail || DEFAULT_THUMBNAIL,
                posterAlt: data?.event?.title ?? "",
                onWatchThreshold: handleWatchThreshold,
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
              <Typography color="textSecondary" variant="h6" component="p">
                {presenters.map(({ id, name }, index) => (
                  <Fragment key={id}>
                    {index > 0 && ", "}
                    <PresenterLink
                      href={getPageUrl("searchResult", { search: name })}
                      // Presenter details (name, email, id) are deliberately not reported.
                      onClick={() =>
                        trackEvent(GA_EVENTS.PRESENTER_LINK_CLICK, ANALYTICS_CATEGORY.SEARCH, { source: "video_detail" })
                      }
                    >
                      {name}
                    </PresenterLink>
                  </Fragment>
                ))}
              </Typography>
              {dataEvent?.event_time && (
                <Typography color="textSecondary" component="time" dateTime={dataEvent.event_time} tabIndex={0}>
                  {format(dataEvent.event_time, "MMM dd, yyyy")}
                </Typography>
              )}
              {displayedViewCount !== undefined && displayedViewCount !== null && (
                <Typography color="textSecondary" variant="bodySmall" component="p" tabIndex={0}>
                  {displayedViewCount.toLocaleString()} {displayedViewCount === 1 ? "view" : "views"}
                </Typography>
              )}
            </StyledDetailSection>
            <StyledNotesSection>
              <Typography variant="h5" component="h2" tabIndex={0}>
                Session Details
              </Typography>
              <div className="description">
                <ReadMore
                  text={dataEvent?.description ?? ""}
                  maxLines={4}
                  showLessText="Show Less"
                  showMoreText="Show More"
                  onToggle={(isExpanded) =>
                    trackEvent(GA_EVENTS.VIDEO_DESCRIPTION_TOGGLE, ANALYTICS_CATEGORY.VIDEO_PLAYER, {
                      action: isExpanded ? "expand" : "collapse",
                      source: "video_detail",
                    })
                  }
                />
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
