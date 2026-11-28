import { render, screen } from "@testing-library/react";

import AppLink from "./appLink";

const mockNextLink = jest.fn();

jest.mock("next/link", () => ({
  __esModule: true,
  default: (props: { href: string; prefetch?: boolean; children: React.ReactNode }) => {
    mockNextLink(props);
    return <a href={props.href}>{props.children}</a>;
  },
}));

describe("AppLink", () => {
  beforeEach(() => mockNextLink.mockClear());

  it("should render a link to the given href", () => {
    render(<AppLink href="/videos">Videos</AppLink>);

    expect(screen.getByRole("link", { name: "Videos" })).toHaveAttribute("href", "/videos");
  });

  it("should always disable prefetching", () => {
    render(<AppLink href="/videos">Videos</AppLink>);

    expect(mockNextLink).toHaveBeenCalledWith(expect.objectContaining({ prefetch: false }));
  });

  it("should keep prefetching off even if a caller forces it on", () => {
    const forcedProps = { href: "/videos", prefetch: true } as unknown as React.ComponentProps<typeof AppLink>;
    render(<AppLink {...forcedProps}>Videos</AppLink>);

    expect(mockNextLink).toHaveBeenCalledWith(expect.objectContaining({ prefetch: false }));
  });
});
