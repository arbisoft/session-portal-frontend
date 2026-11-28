import { act, renderHook, waitFor } from "@/jest/utils/testUtils";
import type { EventsParams } from "@/models/Events";

import {
  eventsApi,
  useGetEventsQuery,
  useIncrementViewCountMutation,
  useRecommendationQuery,
  usePlaylistsQuery,
} from "../events/apiSlice";
import { store } from "../store/configureStore";
import { Providers } from "../store/provider";

describe("eventsApi endpoints", () => {
  it("should fetch all events successfully", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({
        count: 123,
        next: "http://api.example.org/accounts/?page=4",
        previous: "http://api.example.org/accounts/?page=2",
        results: [
          {
            id: 0,
            title: "string",
            description: "string",
            publisher: {
              id: 0,
              first_name: "string",
              last_name: "string",
            },
            event_time: "2025-03-12T11:05:22.534Z",
            event_type: "SESSION",
            status: "DRAFT",
            workstream_id: "string",
            is_featured: true,
            tags: "string",
            thumbnail: "string",
            video_duration: "string",
          },
        ],
      })
    );

    const { result } = renderHook(
      () => useGetEventsQuery({ event_type: "SESSION", page: 1, status: "PUBLISHED", is_featured: true }),
      {
        wrapper: ({ children }) => <Providers>{children}</Providers>,
      }
    );

    await waitFor(() => {
      expect(result.current.data).toEqual({
        count: 123,
        next: "http://api.example.org/accounts/?page=4",
        previous: "http://api.example.org/accounts/?page=2",
        results: [
          {
            id: 0,
            title: "string",
            description: "string",
            publisher: {
              id: 0,
              first_name: "string",
              last_name: "string",
            },
            event_time: "2025-03-12T11:05:22.534Z",
            event_type: "SESSION",
            status: "DRAFT",
            workstream_id: "string",
            is_featured: true,
            tags: "string",
            thumbnail: "string",
            video_duration: "string",
          },
        ],
      });
      expect(result.current.isSuccess).toBe(true);
    });
  });

  it("should merge paginated results and deduplicate events", async () => {
    const initialResponse = {
      count: 123,
      next: "http://api.example.org/accounts/?page=2",
      previous: null,
      results: [
        {
          id: 1,
          title: "Event 1",
          description: "Description 1",
          publisher: { id: 1, first_name: "John", last_name: "Doe" },
          event_time: "2025-03-12T11:05:22.534Z",
          event_type: "SESSION",
          status: "DRAFT",
          workstream_id: "string",
          is_featured: true,
          tags: "string",
          thumbnail: "string",
          video_duration: "string",
        },
      ],
    };

    fetchMock.mockResponseOnce(JSON.stringify(initialResponse));

    const { result, rerender } = renderHook(
      ({ page }) => useGetEventsQuery({ event_type: "SESSION", page, status: "PUBLISHED", is_featured: true }),
      {
        wrapper: ({ children }) => <Providers>{children}</Providers>,
        initialProps: { page: 1 },
      }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ page: 2 });
  });

  it("should build a cache key from every optional param and reset results when page 1 is refetched", async () => {
    const makeEvent = (id: number) => ({ id, title: `Event ${id}` });
    const params: Omit<EventsParams, "page"> = {
      event_type: "SESSION",
      status: "PUBLISHED",
      event_time_after: "2025-01-01",
      event_time_before: "2025-12-31",
      is_featured: false,
      linked_to_events: "True",
      ordering: ["-event_time", "-event_type"],
      page_size: 10,
      playlist: "Playlist",
      search: "query",
      tag: "tag",
    };

    fetchMock.mockResponseOnce(JSON.stringify({ count: 2, next: "n", previous: null, results: [makeEvent(1)] }));
    await store.dispatch(eventsApi.endpoints.getEvents.initiate({ ...params, page: 1 }, { forceRefetch: true }));

    fetchMock.mockResponseOnce(JSON.stringify({ count: 2, next: null, previous: "p", results: [makeEvent(2)] }));
    const second = await store.dispatch(eventsApi.endpoints.getEvents.initiate({ ...params, page: 2 }, { forceRefetch: true }));
    expect(second.data?.results).toHaveLength(2);

    fetchMock.mockResponseOnce(JSON.stringify({ count: 1, next: null, previous: null, results: [makeEvent(3)] }));
    const reset = await store.dispatch(eventsApi.endpoints.getEvents.initiate({ ...params, page: 1 }, { forceRefetch: true }));
    expect(reset.data?.results).toEqual([makeEvent(3)]);
  });

  it("should force refetch when query args change", async () => {
    fetchMock.mockResponse(
      JSON.stringify({
        count: 123,
        next: null,
        previous: null,
        results: [],
      })
    );

    const { result, rerender } = renderHook(
      ({ is_featured }) =>
        useGetEventsQuery({ event_type: "SESSION", page: 1, status: "PUBLISHED", is_featured, search: "test" }),
      {
        wrapper: ({ children }) => <Providers>{children}</Providers>,
        initialProps: { is_featured: true },
      }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ is_featured: false });

    await waitFor(() => expect(result.current.isFetching).toBe(true));
  });

  it("should fetch event types successfully", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify([
        {
          label: "SESSION",
          key: "session",
        },
      ])
    );

    const result = await store.dispatch(eventsApi.endpoints.eventTypes.initiate());

    expect(result.data).toEqual([
      {
        label: "SESSION",
        key: "session",
      },
    ]);
    expect(result.isSuccess).toBe(true);
  });

  it("should fetch event detail successfully", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({
        title: "string",
        video_file: "string",
        duration: 2147483647,
        thumbnail: "string",
        status: "PROCESSING",
        file_size: 9223372036854776000,
        event: {
          id: 0,
          title: "string",
          description: "string",
          publisher: {
            id: 0,
            first_name: "string",
            last_name: "string",
          },
          event_time: "2025-03-12T11:07:29.656Z",
          event_type: "SESSION",
          status: "DRAFT",
          workstream_id: "string",
          is_featured: true,
          tags: "string",
          thumbnail: "string",
          video_duration: "string",
        },
      }),
      { status: 200 }
    );

    const result = await store.dispatch(eventsApi.endpoints.eventDetail.initiate("test-event"));

    expect(result.data).toEqual({
      title: "string",
      video_file: "string",
      duration: 2147483647,
      thumbnail: "string",
      status: "PROCESSING",
      file_size: 9223372036854776000,
      event: {
        id: 0,
        title: "string",
        description: "string",
        publisher: {
          id: 0,
          first_name: "string",
          last_name: "string",
        },
        event_time: "2025-03-12T11:07:29.656Z",
        event_type: "SESSION",
        status: "DRAFT",
        workstream_id: "string",
        is_featured: true,
        tags: "string",
        thumbnail: "string",
        video_duration: "string",
      },
    });
    expect(result.isSuccess).toBe(true);
  });

  it("should fetch event tags successfully", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify([
        {
          id: 0,
          name: "string",
        },
      ]),
      { status: 200 }
    );
    const result = await store.dispatch(eventsApi.endpoints.eventTags.initiate());
    expect(result.data).toEqual([
      {
        id: 0,
        name: "string",
      },
    ]);
    expect(result.isSuccess).toBe(true);
  });

  it("should fetch recommendation videos successfully", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify([
        {
          id: 2,
          title: "asdf",
          description: "asdf",
          publisher: {
            id: 2,
            first_name: "",
            last_name: "",
          },
          event_time: "2025-02-09T12:48:02Z",
          event_type: "SESSION",
          status: "PUBLISHED",
          workstream_id: null,
          is_featured: false,
          tags: ["Competency"],
          thumbnail: "/media/thumbnails/screenshot-7c8c5c09-218d-46c2-9f7c-ed4e91c2d7fb.png",
          video_duration: 3351,
          presenters: [
            {
              user_id: 1,
              first_name: "Qaisar ",
              last_name: "Irfan",
              email: "qaisar.irfan@arbisoft.com",
            },
          ],
          playlists: ["Competency"],
        },
      ])
    );

    const { result } = renderHook(() => useRecommendationQuery({ id: "test-event", page: 1 }), {
      wrapper: ({ children }) => <Providers>{children}</Providers>,
    });
    await waitFor(() => {
      expect(result.current.data).toEqual([
        {
          id: 2,
          title: "asdf",
          description: "asdf",
          publisher: {
            id: 2,
            first_name: "",
            last_name: "",
          },
          event_time: "2025-02-09T12:48:02Z",
          event_type: "SESSION",
          status: "PUBLISHED",
          workstream_id: null,
          is_featured: false,
          tags: ["Competency"],
          thumbnail: "/media/thumbnails/screenshot-7c8c5c09-218d-46c2-9f7c-ed4e91c2d7fb.png",
          video_duration: 3351,
          presenters: [
            {
              user_id: 1,
              first_name: "Qaisar ",
              last_name: "Irfan",
              email: "qaisar.irfan@arbisoft.com",
            },
          ],
          playlists: ["Competency"],
        },
      ]);
      expect(result.current.isSuccess).toBe(true);
    });
  });

  it("should merge paginated results and deduplicate recommendation videos", async () => {
    const page1Response = {
      count: 123,
      next: "http://api.example.org/recommendation/?page=2",
      previous: null,
      results: [
        {
          id: 1,
          title: "Event 1",
          description: "Description 1",
          publisher: { id: 1, first_name: "John", last_name: "Doe" },
          event_time: "2025-03-12T11:05:22.534Z",
          event_type: "SESSION",
          status: "PUBLISHED",
          workstream_id: null,
          is_featured: false,
          tags: ["Competency"],
          thumbnail: "/media/thumbnails/screenshot-7c8c5c09-218d-46c2-9f7c-ed4e91c2d7fb.png",
          video_duration: 3351,
          presenters: [
            {
              user_id: 1,
              first_name: "Qaisar ",
              last_name: "Irfan",
              email: "qaisar.irfan@arbisoft.com",
            },
            {
              id: 2,
              first_name: "Shaheer",
              last_name: "Alam",
              email: "shaheer.alam@arbisoft.com",
            },
          ],
          playlists: ["Competency"],
        },
      ],
    };

    const page2Response = {
      count: 123,
      next: null,
      previous: "http://api.example.org/recommendation/?page=1",
      results: [
        {
          id: 2,
          title: "Event 2",
          description: "Description 2",
          publisher: { id: 2, first_name: "Jane", last_name: "Smith" },
          event_time: "2025-03-13T11:05:22.534Z",
          event_type: "SESSION",
          status: "PUBLISHED",
          workstream_id: null,
          is_featured: false,
          tags: ["Competency"],
          thumbnail: "/media/thumbnails/screenshot-7c8c5c09-218d-46c2-9f7c-ed4e91c2d7fb.png",
          video_duration: 3351,
          presenters: [
            {
              user_id: 1,
              first_name: "Shaheer",
              last_name: "Alam",
              email: "shaheer.alam@arbisoft.com",
            },
          ],
          playlists: ["Competency"],
        },
      ],
    };

    fetchMock.mockResponseOnce(JSON.stringify(page1Response));
    fetchMock.mockResponseOnce(JSON.stringify(page2Response));

    const { result, rerender } = renderHook(({ page }) => useRecommendationQuery({ id: "1", page, page_size: 12 }), {
      wrapper: ({ children }) => <Providers>{children}</Providers>,
      initialProps: { page: 1 },
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.results.length).toBe(1);

    rerender({ page: 2 });

    await waitFor(() => expect(result.current.data?.results.length).toBe(2));
  });

  it("should reset the recommendation list when page 1 is fetched again", async () => {
    const makeVideo = (id: number) => ({ id, title: `Video ${id}`, slug: `video-${id}` });
    const args = { id: "reset-video", page_size: 10 };

    fetchMock.mockResponseOnce(JSON.stringify({ count: 2, next: "n", previous: null, results: [makeVideo(1)] }));
    await store.dispatch(eventsApi.endpoints.recommendation.initiate({ ...args, page: 1 }, { forceRefetch: true }));

    fetchMock.mockResponseOnce(JSON.stringify({ count: 2, next: null, previous: "p", results: [makeVideo(2)] }));
    const second = await store.dispatch(
      eventsApi.endpoints.recommendation.initiate({ ...args, page: 2 }, { forceRefetch: true })
    );
    expect(second.data?.results).toHaveLength(2);

    fetchMock.mockResponseOnce(JSON.stringify({ count: 1, next: null, previous: null, results: [makeVideo(3)] }));
    const reset = await store.dispatch(eventsApi.endpoints.recommendation.initiate({ ...args, page: 1 }, { forceRefetch: true }));
    expect(reset.data?.results).toEqual([makeVideo(3)]);
  });

  it("should fetch playlist successfully", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify([
        {
          id: 1,
          name: "AMA",
        },
        {
          id: 2,
          name: "Competency",
        },
      ])
    );

    const { result } = renderHook(() => usePlaylistsQuery(), {
      wrapper: ({ children }) => <Providers>{children}</Providers>,
    });
    await waitFor(() => {
      expect(result.current.data).toEqual([
        {
          id: 1,
          name: "AMA",
        },
        {
          id: 2,
          name: "Competency",
        },
      ]);
      expect(result.current.isSuccess).toBe(true);
    });
  });

  it("should POST to the view endpoint and return the updated view count", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ view_count: 42 }));

    const { result } = renderHook(() => useIncrementViewCountMutation(), {
      wrapper: ({ children }) => <Providers>{children}</Providers>,
    });

    let response: { view_count: number } | undefined;
    await act(async () => {
      response = await result.current[0]("my-video").unwrap();
    });

    expect(response).toEqual({ view_count: 42 });
    const request = fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0] as Request;
    expect(request.method).toBe("POST");
    expect(request.url).toContain("/bff/events/videoasset/my-video/view");
  });

  describe("incrementViewCount cache update", () => {
    const cachedViewCount = (slug: string) => eventsApi.endpoints.eventDetail.select(slug)(store.getState()).data?.view_count;

    it("should write the counted value into that video's cached detail only", async () => {
      fetchMock.mockResponseOnce(JSON.stringify({ view_count: 0 }));
      await store.dispatch(eventsApi.endpoints.eventDetail.initiate("counted-video"));
      fetchMock.mockResponseOnce(JSON.stringify({ view_count: 7 }));
      await store.dispatch(eventsApi.endpoints.eventDetail.initiate("other-video"));

      fetchMock.mockResponseOnce(JSON.stringify({ view_count: 1 }));
      await store.dispatch(eventsApi.endpoints.incrementViewCount.initiate("counted-video"));

      expect(cachedViewCount("counted-video")).toBe(1);
      expect(cachedViewCount("other-video")).toBe(7);
    });

    it("should keep the cached count when the view request fails", async () => {
      fetchMock.mockResponseOnce(JSON.stringify({ view_count: 2 }));
      await store.dispatch(eventsApi.endpoints.eventDetail.initiate("failing-video"));

      fetchMock.mockResponseOnce(JSON.stringify({ detail: "boom" }), { status: 500 });
      const result = await store.dispatch(eventsApi.endpoints.incrementViewCount.initiate("failing-video"));

      expect(result.error).toBeDefined();
      expect(cachedViewCount("failing-video")).toBe(2);
    });
  });
});
