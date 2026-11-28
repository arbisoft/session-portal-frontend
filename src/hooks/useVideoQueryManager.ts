import { useEffect, useMemo, useRef, useState } from "react";

import { defaultParams } from "@/features/VideosListingPage/types";
import { EventsParams } from "@/models/Events";
import { parseNonPassedParams } from "@/utils/utils";

export function useVideoQueryManager(searchParams: URLSearchParams) {
  const [page, setPage] = useState(1);

  const parsedParams = useMemo(
    () => ({
      tag: searchParams.get("tag") || null,
      playlist: searchParams.get("playlist") || null,
      search: searchParams.get("search") || null,
      order: searchParams.get("order") || null,
      year: searchParams.get("year") || null,
    }),
    [searchParams]
  );

  const prevParamsRef = useRef<typeof parsedParams | null>(null);

  useEffect(() => {
    setPage(1);
    prevParamsRef.current = parsedParams;
  }, [parsedParams.tag, parsedParams.playlist, parsedParams.search, parsedParams.order, parsedParams.year]);

  const apiParams = useMemo(() => {
    const prevParams = prevParamsRef.current;
    const paramsChanged =
      !prevParams ||
      prevParams.tag !== parsedParams.tag ||
      prevParams.playlist !== parsedParams.playlist ||
      prevParams.search !== parsedParams.search ||
      prevParams.order !== parsedParams.order ||
      prevParams.year !== parsedParams.year;

    const year = parsedParams.year && /^\d{4}$/.test(parsedParams.year) ? parsedParams.year : null;

    return parseNonPassedParams({
      ...defaultParams,
      page: paramsChanged ? 1 : page,
      page_size: 12,
      ordering: parsedParams.order ? [parsedParams.order] : ["-event_time"],
      search: parsedParams.search ?? undefined,
      tag: parsedParams.search ? "" : (parsedParams.tag ?? ""),
      playlist: parsedParams.search ? "" : (parsedParams.playlist ?? ""),
      // Built as plain strings: new Date("2024") is UTC midnight, which is still 2023 in timezones behind UTC.
      event_time_after: year ? `${year}-01-01` : undefined,
      event_time_before: year ? `${year}-12-31` : undefined,
    }) as EventsParams;
  }, [page, parsedParams]);

  return {
    page,
    setPage,
    parsedParams,
    apiParams,
  };
}
