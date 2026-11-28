import { act, customRender as render } from "@/jest/utils/testUtils";
import { ANALYTICS_CATEGORY, GA_EVENTS, trackEvent } from "@/utils/analytics";

import SearchResultsPage from "./searchResultsPage";

jest.mock("@/utils/analytics", () => ({
  ...jest.requireActual("@/utils/analytics"),
  trackEvent: jest.fn(),
}));

let mockSearch = "react";
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams({ search: mockSearch }),
}));

jest.mock("@/components/containers/MainLayoutContainer", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock("@/components/VideoCard", () => ({
  __esModule: true,
  default: ({ data }: { data: { title: string } }) => <div data-testid="search-card">{data.title}</div>,
}));

let mockEndReached: (() => void) | undefined;
jest.mock("react-virtuoso", () => ({
  Virtuoso: ({
    data,
    itemContent,
    endReached,
  }: {
    data: unknown[];
    itemContent: (index: number, item: unknown) => React.ReactNode;
    endReached: () => void;
  }) => {
    mockEndReached = endReached;
    return <div>{data.map((item, index) => itemContent(index, item))}</div>;
  },
}));

const mockGetEvents = jest.fn();
const results = {
  count: 30,
  next: "next-page",
  previous: null,
  results: [{ id: 1, slug: "a", title: "A talk", description: "", event_time: "2025-01-01T00:00:00Z", presenters: [] }],
};
jest.mock("@/redux/events/apiSlice", () => ({
  useLazyGetEventsQuery: () => [
    mockGetEvents,
    { data: results, isFetching: false, isLoading: false, isUninitialized: false, isError: false },
  ],
}));

describe("SearchResultsPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearch = "react";
    mockEndReached = undefined;
  });

  it("should request page 1 of a new search term after scrolling the previous one", () => {
    const { rerender } = render(<SearchResultsPage />);
    act(() => mockEndReached?.());
    expect(mockGetEvents).toHaveBeenLastCalledWith(expect.objectContaining({ search: "react", page: 2 }));

    mockSearch = "go";
    rerender(<SearchResultsPage />);

    const calls = mockGetEvents.mock.calls.map(([params]) => params);
    expect(calls).toContainEqual(expect.objectContaining({ search: "go", page: 1 }));
    expect(calls).not.toContainEqual(expect.objectContaining({ search: "go", page: 2 }));
  });

  it("should not send the search term to analytics", () => {
    render(<SearchResultsPage />);
    act(() => mockEndReached?.());

    expect(trackEvent).toHaveBeenCalledWith(GA_EVENTS.SEARCH_RESULTS_VIEW, ANALYTICS_CATEGORY.SEARCH, { results_count: 30 });
    expect(trackEvent).toHaveBeenCalledWith(GA_EVENTS.SEARCH_LOAD_MORE, ANALYTICS_CATEGORY.SEARCH, { next_page: 2 });
    const payloads = (trackEvent as jest.Mock).mock.calls.map(([, , payload]) => payload);
    expect(payloads).not.toContainEqual(expect.objectContaining({ query: expect.anything() }));
  });
});
