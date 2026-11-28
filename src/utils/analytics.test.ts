import { sendGTMEvent } from "@next/third-parties/google";

import { ANALYTICS_CATEGORY, GA_EVENTS, trackEvent } from "./analytics";

jest.mock("@next/third-parties/google", () => ({
  sendGTMEvent: jest.fn(),
}));

describe("trackEvent", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it("should forward the event, category, and params to sendGTMEvent", () => {
    trackEvent(GA_EVENTS.SEARCH_LOAD_MORE, ANALYTICS_CATEGORY.SEARCH, { next_page: 2 });

    expect(sendGTMEvent).toHaveBeenCalledWith({
      event: GA_EVENTS.SEARCH_LOAD_MORE,
      event_category: ANALYTICS_CATEGORY.SEARCH,
      next_page: 2,
    });
  });

  it("should forward the event and category without params when none are given", () => {
    trackEvent(GA_EVENTS.LOGOUT, ANALYTICS_CATEGORY.AUTH);

    expect(sendGTMEvent).toHaveBeenCalledWith({
      event: GA_EVENTS.LOGOUT,
      event_category: ANALYTICS_CATEGORY.AUTH,
    });
  });
});
