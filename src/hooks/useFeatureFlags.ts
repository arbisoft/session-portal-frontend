import { useSearchParams } from "next/navigation";

import { FEATURE_FLAGS } from "@/constants/featureFlags";

import packageFile from "../../package.json";

type FeatureFlag = {
  enabled: boolean;
  minVersion: string;
};

// Compares plain "major.minor.patch" versions, which is all the flag config uses.
const isVersionAtLeast = (version: string, minVersion: string) => {
  const current = version.split(".").map(Number);
  const minimum = minVersion.split(".").map(Number);

  for (let index = 0; index < 3; index += 1) {
    const difference = (current[index] ?? 0) - (minimum[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
};

type FEATURE_FLAG_KEY = keyof typeof FEATURE_FLAGS;

type FeatureFlags = Record<FEATURE_FLAG_KEY, FeatureFlag>;

export const getFeatureFlags = (query: Record<string, string | string[] | undefined>) => {
  const flags: FeatureFlags = { ...FEATURE_FLAGS };

  const isFeatureEnabled = (featureName: FEATURE_FLAG_KEY): boolean => {
    const feature = flags[featureName];

    if (!feature) return false;

    // Prioritize URL flag override
    const urlFeatureValue = query[featureName]?.toString().toLowerCase();

    if (urlFeatureValue === "true") return true;
    if (urlFeatureValue === "false") return false;

    // Check feature flag configuration and package version
    return feature.enabled && isVersionAtLeast(packageFile.version, feature.minVersion || "0.0.0");
  };

  return { isFeatureEnabled, flags };
};

export const useFeatureFlags = () => {
  const urlParams = useSearchParams();

  return getFeatureFlags(Object.fromEntries(urlParams.entries()));
};
