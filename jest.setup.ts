import { randomUUID } from "node:crypto";

import "@testing-library/jest-dom";
import "whatwg-fetch";
import { cleanup } from "@testing-library/react";
import { enableFetchMocks } from "jest-fetch-mock";

process.env.API_UPSTREAM_ORIGIN = "http://localhost:1234";
process.env.NEXT_PUBLIC_API_ORIGIN = "http://localhost:1234";

if (!crypto.randomUUID) Object.defineProperty(crypto, "randomUUID", { value: randomUUID });

enableFetchMocks();

jest.mock("@/hooks/useFeatureFlags", () => ({
  __esModule: true,
  useFeatureFlags: jest.fn(),
}));

afterEach(() => cleanup());
beforeEach(() => fetchMock.resetMocks());

// @ts-ignore
global.preloadedState = {
  login: {
    session: {
      refresh: "test-refresh",
      access: "test-access",
      user_info: {
        avatar: undefined,
        first_name: "Test",
        full_name: "Test User",
        last_name: "User",
      },
    },
    error: null,
    isLoading: false,
  },
};
