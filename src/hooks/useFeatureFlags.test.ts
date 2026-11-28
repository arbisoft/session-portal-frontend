// jest.setup.ts mocks this module for every suite; this one tests the real implementation.
jest.unmock("@/hooks/useFeatureFlags");

const { getFeatureFlags } = jest.requireActual<typeof import("./useFeatureFlags")>("./useFeatureFlags");

jest.mock("../../package.json", () => ({ version: "1.3.6" }));

jest.mock("@/constants/featureFlags", () => ({
  FEATURE_FLAGS: {
    darkModeSwitcher: { enabled: true, minVersion: "1.2.0" },
    newerMinor: { enabled: true, minVersion: "1.10.0" },
    samePatch: { enabled: true, minVersion: "1.3.6" },
    newerPatch: { enabled: true, minVersion: "1.3.7" },
    disabled: { enabled: false, minVersion: "0.0.0" },
  },
}));

describe("getFeatureFlags", () => {
  const isEnabled = (flag: string, query: Record<string, string> = {}) =>
    getFeatureFlags(query).isFeatureEnabled(flag as Parameters<ReturnType<typeof getFeatureFlags>["isFeatureEnabled"]>[0]);

  it("should enable a flag whose minimum version is older than or equal to the app version", () => {
    expect(isEnabled("darkModeSwitcher")).toBe(true);
    expect(isEnabled("samePatch")).toBe(true);
  });

  it("should compare version parts as numbers, not text", () => {
    expect(isEnabled("newerMinor")).toBe(false);
    expect(isEnabled("newerPatch")).toBe(false);
  });

  it("should let the URL override the config either way", () => {
    expect(isEnabled("disabled", { disabled: "true" })).toBe(true);
    expect(isEnabled("darkModeSwitcher", { darkModeSwitcher: "false" })).toBe(false);
  });

  it("should treat an unknown flag as disabled", () => {
    expect(isEnabled("doesNotExist")).toBe(false);
  });
});
