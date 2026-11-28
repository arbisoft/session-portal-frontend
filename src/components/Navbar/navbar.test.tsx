import { ReactElement } from "react";

import { sendGTMEvent } from "@next/third-parties/google";
import { configureStore } from "@reduxjs/toolkit";
import { useSearchParams } from "next/navigation";
import { Provider, useDispatch, useSelector } from "react-redux";

import { logoutAndClearCookie } from "@/app/login/actions";
import { useFeatureFlags } from "@/hooks/useFeatureFlags";
import { fireEvent, screen, waitFor, render, RenderOptions, act } from "@/jest/utils/testUtils";
import { selectIsStaff, selectUserInfo } from "@/redux/login/selectors";
import { loginActions } from "@/redux/login/slice";
import { persistor } from "@/redux/store/configureStore";
import { ANALYTICS_CATEGORY, GA_EVENTS } from "@/utils/analytics";

import ThemeProvider from "../theme/theme-provider";

import Navbar from "./navbar";

// Mock logout action to avoid Next.js cookie API during tests
jest.mock("@/app/login/actions", () => ({
  logoutAndClearCookie: jest.fn(),
}));

jest.mock("@next/third-parties/google", () => ({
  sendGTMEvent: jest.fn(),
}));

jest.mock("next/navigation", () => ({
  ...jest.requireActual("next/navigation"),
  useSearchParams: jest.fn(),
}));

jest.mock("react-redux", () => ({
  ...jest.requireActual("react-redux"),
  useDispatch: jest.fn(),
  useSelector: jest.fn(),
}));

jest.mock("@/redux/store/configureStore", () => ({
  persistor: {
    purge: jest.fn(),
    persist: jest.fn(),
  },
}));

const mockNavigateTo = jest.fn();
jest.mock("@/hooks/useNavigation", () => ({
  __esModule: true,
  default: () => ({
    navigateTo: mockNavigateTo,
  }),
}));

const mockStore = configureStore({
  reducer: {
    login: () => ({
      userInfo: {
        full_name: "John Doe",
        avatar: "https://example.com/avatar.jpg",
      },
    }),
  },
});

const customRender = (ui: ReactElement, options?: Omit<RenderOptions, "wrapper">) =>
  render(ui, {
    wrapper: ({ children }) => (
      <Provider store={mockStore}>
        <ThemeProvider>{children}</ThemeProvider>
      </Provider>
    ),
    ...options,
  });

describe("Navbar Component", () => {
  const mockDispatch = jest.fn();
  const mockUserInfo = {
    full_name: "John Doe",
    avatar: "https://example.com/avatar.jpg",
  };

  const mockSelectors = (isStaff: boolean) =>
    (useSelector as unknown as jest.Mock).mockImplementation((selector) => {
      if (selector === selectUserInfo) return mockUserInfo;
      if (selector === selectIsStaff) return isStaff;
      return undefined;
    });

  beforeEach(() => {
    mockSelectors(false);

    (useDispatch as unknown as jest.Mock).mockReturnValue(mockDispatch);
    (useSearchParams as jest.Mock).mockReturnValue({
      get: jest.fn().mockReturnValue("test search"),
    });

    (useFeatureFlags as jest.Mock).mockReturnValue({
      isFeatureEnabled: (feature: string) => feature === "test",
    });

    jest.clearAllMocks();
  });

  test("should render Navbar without crashing", async () => {
    customRender(<Navbar />);
    await waitFor(() => {
      expect(screen.getByTestId("navbar")).toBeInTheDocument();
    });
  });

  test("should render arbisoft logo and text", async () => {
    customRender(<Navbar />);
    await waitFor(() => {
      expect(screen.getByText("Arbisoft Sessions Portal")).toBeInTheDocument();
      expect(screen.getByTestId("arbisoftLogo")).toBeInTheDocument();
    });
  });

  test("should show the user's initial when there is no avatar picture", async () => {
    mockUserInfo.avatar = null as unknown as string;
    customRender(<Navbar />);

    await waitFor(() => expect(screen.getByTestId("avatar-btn")).toHaveTextContent("J"));
    mockUserInfo.avatar = "https://example.com/avatar.jpg";
  });

  test("should render avatar button", async () => {
    customRender(<Navbar />);
    await waitFor(() => {
      expect(screen.getByTestId("avatar-btn")).toBeInTheDocument();
    });
  });

  test("should open user menu when avatar is clicked", async () => {
    customRender(<Navbar />);
    fireEvent.click(screen.getByTestId("avatar-btn"));
    await waitFor(() => {
      expect(screen.getByText("Logout")).toBeInTheDocument();
    });
  });

  test("should close user menu when menu item is clicked", async () => {
    customRender(<Navbar />);
    fireEvent.click(screen.getByTestId("avatar-btn"));
    fireEvent.click(screen.getByTestId("Logout"));

    await waitFor(() => {
      expect(screen.queryByText("Logout")).not.toBeVisible();
    });
  });

  test("should focus on search input when clicked", () => {
    customRender(<Navbar />);
    const searchInput = screen.getByTestId("search-query");
    act(() => {
      searchInput.focus();
    });
    expect(searchInput).toHaveFocus();
  });

  test("should navigate on search submit", () => {
    customRender(<Navbar />);
    const searchInput = screen.getByPlaceholderText("Search...");
    fireEvent.change(searchInput, { target: { value: "some test search" } });
    fireEvent.submit(searchInput.closest("form")!);
    expect(mockNavigateTo).toHaveBeenCalledWith("searchResult", { search: "some test search" });
  });

  test("should track a search submit without sending the search term", () => {
    customRender(<Navbar />);
    const searchInput = screen.getByPlaceholderText("Search...");
    fireEvent.change(searchInput, { target: { value: "Jane Doe" } });
    fireEvent.submit(searchInput.closest("form")!);

    expect(sendGTMEvent).toHaveBeenCalledWith({ event: GA_EVENTS.SEARCH_SUBMIT, event_category: ANALYTICS_CATEGORY.SEARCH });
  });

  test("should display tooltip on avatar button hover", async () => {
    customRender(<Navbar />);

    await act(async () => {
      fireEvent.mouseOver(screen.getByTestId("avatar-btn"));
    });

    expect(await screen.findByText("Open settings")).toBeInTheDocument();
  });

  test("should clear search input when cancel icon is clicked", () => {
    customRender(<Navbar />);
    const searchInput = screen.getByTestId("search-query");
    fireEvent.change(searchInput, { target: { value: "Test Query" } });
    expect(searchInput).toHaveValue("Test Query");
    fireEvent.click(screen.getByTestId("cancelIcon"));
    expect(searchInput).toHaveValue("");
  });

  test("should call logout and purge persistor when logout is clicked", async () => {
    customRender(<Navbar />);
    fireEvent.click(screen.getByTestId("avatar-btn"));
    fireEvent.click(screen.getByText("Logout"));

    expect(mockDispatch).toHaveBeenCalledWith(loginActions.logout());
    expect(persistor.purge).toHaveBeenCalled();
    await waitFor(() => expect(persistor.persist).toHaveBeenCalled());
    expect(logoutAndClearCookie).toHaveBeenCalled();
  });

  test("should render ThemeToggle in the user menu", () => {
    (useFeatureFlags as jest.Mock).mockReturnValue({
      isFeatureEnabled: (feature: string) => feature === "darkModeSwitcher",
    });
    customRender(<Navbar />);
    fireEvent.click(screen.getByRole("dark-mode-button"));
    expect(screen.getByRole("dark-mode-button")).toBeInTheDocument();
  });

  test("should navigate to the videos page when logo is clicked", () => {
    customRender(<Navbar />);
    const logo = screen.getByTestId("navbar-logo");
    fireEvent.click(logo);
    expect(logo).toHaveAttribute("href", "/videos");
  });

  test("should not navigate on search submit when query is empty", () => {
    customRender(<Navbar />);
    const searchInput = screen.getByPlaceholderText("Search...");
    fireEvent.change(searchInput, { target: { value: "   " } }); // only spaces
    fireEvent.submit(searchInput.closest("form")!);
    expect(mockNavigateTo).not.toHaveBeenCalled();
  });

  test("should match snapshot", () => {
    const { asFragment } = customRender(<Navbar />);
    expect(asFragment()).toMatchSnapshot();
  });

  it("should hide Upload a video menu item for non-staff users", () => {
    mockSelectors(false);

    customRender(<Navbar />);

    expect(screen.queryByText("Upload a video")).not.toBeInTheDocument();
  });

  it("should show Upload a video menu item for staff users", () => {
    mockSelectors(true);

    customRender(<Navbar />);

    expect(screen.getByText("Upload a video")).toBeInTheDocument();
  });

  it("should track nav_upload_video_click when Upload a video is clicked", () => {
    mockSelectors(true);

    customRender(<Navbar />);

    fireEvent.click(screen.getByText("Upload a video"));

    expect(sendGTMEvent).toHaveBeenCalledWith({
      event: GA_EVENTS.NAV_UPLOAD_VIDEO_CLICK,
      event_category: ANALYTICS_CATEGORY.NAVIGATION,
    });
  });

  it("should call onDrawerToggle when Enter key is pressed", () => {
    const mockToggle = jest.fn();

    render(<Navbar shouldShowDrawer onDrawerToggle={mockToggle} />);

    const drawerButton = screen.getByTestId("open-drawer");
    fireEvent.keyDown(drawerButton, { key: "Enter" });

    expect(mockToggle).toHaveBeenCalledTimes(1);
  });

  it("should call onDrawerToggle when Space key is pressed", () => {
    const mockToggle = jest.fn();

    render(<Navbar shouldShowDrawer onDrawerToggle={mockToggle} />);

    const drawerButton = screen.getByTestId("open-drawer");
    fireEvent.keyDown(drawerButton, { key: " " }); // Space
    expect(mockToggle).toHaveBeenCalledTimes(1);
  });

  it("should have aria-label='open drawer' when closed", () => {
    render(<Navbar shouldShowDrawer />);
    const toggleButton = screen.getByTestId("open-drawer");
    expect(toggleButton).toHaveAttribute("aria-label", "open drawer");
  });

  it("should track a close action and have aria-label='close drawer' when the drawer is open", () => {
    const mockToggle = jest.fn();

    render(<Navbar shouldShowDrawer isDrawerOpen onDrawerToggle={mockToggle} />);

    const toggleButton = screen.getByTestId("open-drawer");
    expect(toggleButton).toHaveAttribute("aria-label", "close drawer");

    fireEvent.click(toggleButton);

    expect(sendGTMEvent).toHaveBeenCalledWith(expect.objectContaining({ event: GA_EVENTS.NAV_DRAWER_TOGGLE, action: "close" }));
    expect(mockToggle).toHaveBeenCalledTimes(1);
  });

  it("should set empty searchQuery when URL param is missing", () => {
    (useSearchParams as jest.Mock).mockReturnValue({
      get: jest.fn().mockReturnValue(null),
    });

    const { getByTestId } = render(<Navbar />);
    const input = getByTestId("search-query") as HTMLInputElement;
    expect(input.value).toBe("");
  });
});
