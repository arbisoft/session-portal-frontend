import { renderHook } from "@testing-library/react";

import { useVideoQueryManager } from "./useVideoQueryManager";

const paramsFor = (query: string) => renderHook(() => useVideoQueryManager(new URLSearchParams(query))).result.current.apiParams;

describe("useVideoQueryManager", () => {
  it("should cover the whole selected year as plain dates, whatever the local timezone", () => {
    const params = paramsFor("year=2024");

    expect(params.event_time_after).toBe("2024-01-01");
    expect(params.event_time_before).toBe("2024-12-31");
  });

  it("should ignore a year that is not four digits", () => {
    const params = paramsFor("year=abc");

    expect(params.event_time_after).toBeUndefined();
    expect(params.event_time_before).toBeUndefined();
  });

  it("should start at page 1 with newest first by default", () => {
    const params = paramsFor("");

    expect(params.page).toBe(1);
    expect(params.ordering).toEqual(["-event_time"]);
  });
});
