import type { ComponentProps } from "react";

import NextLink from "next/link";

export type AppLinkProps = Omit<ComponentProps<typeof NextLink>, "prefetch">;

/**
 * The only sanctioned wrapper around `next/link`. Prefetching is always off, so routes and their
 * RSC payloads load only when the user actually navigates. Direct `next/link` imports are blocked by ESLint.
 */
const AppLink = (props: AppLinkProps) => <NextLink {...props} prefetch={false} />;

export default AppLink;
