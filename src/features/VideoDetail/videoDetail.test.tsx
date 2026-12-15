import { fireEvent, render, screen } from "@testing-library/react";

import VideoDetail from "./videoDetail";

const mockReplace = jest.fn();
const mockDetail = jest.fn();
const mockRefetch = jest.fn();
jest.mock("next/navigation", () => ({
  useParams: () => ({ videoId: "old" }),
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@/redux/events/apiSlice", () => ({
  useEventDetailQuery: () => mockDetail(),
  usePlaybackQuery: () => ({}),
  useIncrementViewCountMutation: () => [jest.fn(), {}],
  useSaveProgressMutation: () => [jest.fn()],
  useRecommendationQuery: () => ({}),
}));
jest.mock(
  "@/components/containers/MainLayoutContainer",
  () =>
    ({ children }: { children: React.ReactNode }) =>
      children
);
jest.mock("@/components/ReadMore", () => () => null);
jest.mock(
  "@/components/VideoPlayer",
  () =>
    function MockPlayer({ videoSrc, onGrantError }: { videoSrc: string; onGrantError: VoidFunction }) {
      return <button onClick={onGrantError}>{videoSrc}</button>;
    }
);

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState({}, "", "/videos/old?t=30#chapter");
});

it("should replace an alias with the canonical path before starting playback", () => {
  mockDetail.mockReturnValue({ currentData: { event: { slug: "new" } } });
  render(<VideoDetail />);
  expect(mockReplace).toHaveBeenCalledWith("/videos/new?t=30#chapter");
  expect(screen.queryByRole("button")).toBeNull();
});

it("should offer search and home for ambiguous links", () => {
  mockDetail.mockReturnValue({ error: { status: 409, data: { code: "ambiguous_slug" } } });
  render(<VideoDetail />);
  expect(screen.getByRole("link", { name: "Search sessions" })).toHaveAttribute("href", "/videos/results");
  expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/videos");
  expect(mockReplace).not.toHaveBeenCalled();
});

it("should use the cookie stream and refresh rejected grants only once per detail", () => {
  mockDetail.mockReturnValue({
    currentData: {
      view_count: 1284,
      video_file: "/api/v1/events/videoasset/old/stream/",
      event: { slug: "old", presenters: [], event_time: "2025-01-02T12:00:00Z" },
    },
    refetch: mockRefetch,
  });
  render(<VideoDetail />);
  expect(screen.getByText("1,284 views")).toBeVisible();
  const player = screen.getByRole("button", { name: "/bff/video/old" });
  fireEvent.click(player);
  fireEvent.click(player);
  expect(mockRefetch).toHaveBeenCalledTimes(1);
});
