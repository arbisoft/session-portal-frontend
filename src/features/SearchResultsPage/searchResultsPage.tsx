"use client";

import React, { useEffect, useState } from "react";

import SearchOutlinedIcon from "@mui/icons-material/SearchOutlined";
import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useSearchParams } from "next/navigation";
import { Virtuoso } from "react-virtuoso";

import MainLayoutContainer from "@/components/containers/MainLayoutContainer";
import EmptyState from "@/components/EmptyState";
import VideoCard from "@/components/VideoCard";
import { BASE_URL, DEFAULT_THUMBNAIL } from "@/constants/constants";
import { EventsParams } from "@/models/Events";
import { useLazyGetEventsQuery } from "@/redux/events/apiSlice";
import { ANALYTICS_CATEGORY, GA_EVENTS, trackEvent } from "@/utils/analytics";
import { convertSecondsToFormattedTime, formatDateTime, fullName, parseNonPassedParams } from "@/utils/utils";

import { FilterBox, SearchCardLoadingState, SearchResultsContainer } from "./styled";
import { defaultParams } from "./types";

const loaderCards: number[] = Array.from({ length: 5 }, (_, index) => index);

const LoaderSkeleton = () => (
  <SearchCardLoadingState>
    <Skeleton width={400} height={242} variant="rounded" />
    <Box sx={{ width: "calc( 100% - 400px )" }}>
      <Skeleton width="100%" height={30} />
      <Skeleton width={250} height={30} />
      <br />
      <Skeleton width={100} height={20} />
      <Skeleton width={100} height={20} />
      <br />
      <Skeleton width="100%" height={20} />
      <Skeleton width="100%" height={20} />
      <Skeleton width="100%" height={20} />
      <Skeleton width="100%" height={20} />
    </Box>
  </SearchCardLoadingState>
);

const SearchResultsPage = () => {
  const searchParams = useSearchParams();
  const theme = useTheme();

  const isLargeScreen = useMediaQuery(theme.breakpoints.up("lg"));

  const search = (searchParams?.get("search") ?? "").trim();
  // The page belongs to the term it was reached with, so a new search starts again at page 1 in the same render
  // instead of sending the new term with the previous term's page number.
  const [pagination, setPagination] = useState({ search, page: 1 });
  const page = pagination.search === search ? pagination.page : 1;

  const [getEvents, { data: videoListings, isFetching, isLoading, isUninitialized, isError }] = useLazyGetEventsQuery();

  const isDataLoading = isLoading || isUninitialized;

  useEffect(() => {
    const params: EventsParams = {
      ...defaultParams,
      page_size: 10,
      page,
      search: search || undefined,
    };

    const updatedParams = parseNonPassedParams(params) as EventsParams;
    getEvents(updatedParams);
  }, [search, page]);

  useEffect(() => {
    if (!isFetching && !isUninitialized && page === 1) {
      trackEvent(GA_EVENTS.SEARCH_RESULTS_VIEW, ANALYTICS_CATEGORY.SEARCH, {
        // The term is not reported: presenter links search by a person's full name.
        results_count: videoListings?.count ?? 0,
      });
    }
  }, [videoListings, isFetching]);

  const renderSkeletons = () => loaderCards.map((key) => <LoaderSkeleton key={key} />);

  const renderVideoResults = () => (
    <Virtuoso
      useWindowScroll
      style={{ height: "100%" }}
      data={videoListings?.results ?? []}
      increaseViewportBy={400}
      endReached={() => {
        if (!isFetching && videoListings?.next) {
          trackEvent(GA_EVENTS.SEARCH_LOAD_MORE, ANALYTICS_CATEGORY.SEARCH, { next_page: page + 1 });
          setPagination({ search, page: page + 1 });
        }
      }}
      itemContent={(_, event) => (
        <Box sx={{ pb: 4, height: isLargeScreen ? 260 : undefined }}>
          <VideoCard
            data={{
              description: event.description,
              event_time: formatDateTime(event.event_time),
              organizer: event.presenters.map(fullName).join(", "),
              thumbnail: event.thumbnail ? BASE_URL.concat(event.thumbnail) : DEFAULT_THUMBNAIL,
              title: event.title,
              video_duration: convertSecondsToFormattedTime(event.video_duration),
              video_file: event.video_file ? BASE_URL.concat(event.video_file) : undefined,
            }}
            width="100%"
            variant="search-card"
            href={`/videos/${event.slug}`}
          />
        </Box>
      )}
      components={{
        Footer: () => (isFetching && !!videoListings?.next ? <LoaderSkeleton /> : null),
      }}
    />
  );

  const renderNoResults = () => (
    <EmptyState heading={<>No videos found for{" " + search}</>} icon={<SearchOutlinedIcon sx={{ fontSize: 48 }} />} />
  );

  const renderResults = () => {
    if (isError) return renderNoResults();
    if (isDataLoading) return renderSkeletons();
    if (videoListings?.results?.length) return renderVideoResults();
    return renderNoResults();
  };

  return (
    <MainLayoutContainer isLeftSidebarVisible={isLargeScreen} shouldShowDrawer={!isLargeScreen} maxWidth={false}>
      {(videoListings?.results.length ?? 0) > 0 && (
        <FilterBox>
          <Stack>
            <Typography variant="h2">Showing search results for {search}</Typography>
          </Stack>
        </FilterBox>
      )}

      <Box sx={{ width: "100%", height: "100%" }}>
        <SearchResultsContainer>{renderResults()}</SearchResultsContainer>
      </Box>
    </MainLayoutContainer>
  );
};

export default SearchResultsPage;
