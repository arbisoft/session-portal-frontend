import { customRender as render, fireEvent, screen, waitFor } from "@/jest/utils/testUtils";

import EventVideoCard from "./EventVideoCard";

it("should renew a signed card thumbnail from its event detail only once", async () => {
  const thumbnail = "/api/v1/thumb.webp?st=old";
  const fresh = "/api/v1/thumb.webp?st=fresh";
  const data = { thumbnail, organizer: "Ada", event_time: "Today", title: "Example", video_duration: "02:30" };
  fetchMock.mockResponseOnce(JSON.stringify({ thumbnail: fresh }));
  render(<EventVideoCard slug="example" data={data} />);
  const image = screen.getByTestId("video-card-image");
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.error(image);
  await waitFor(() => expect(image).toHaveProperty("src", window.location.origin + fresh));
  fireEvent.error(image);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
