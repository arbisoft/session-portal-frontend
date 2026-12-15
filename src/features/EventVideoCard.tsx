import VideoCard, { VideoCardProps } from "@/components/VideoCard";
import { useLazyEventDetailQuery } from "@/redux/events/apiSlice";
import { mediaUrl, validSlug } from "@/utils/media";

type Props = Omit<VideoCardProps, "href" | "refreshThumbnail"> & { slug: string };

export default function EventVideoCard({ slug, ...props }: Props) {
  const [getEventDetail] = useLazyEventDetailQuery();
  const refreshThumbnail = async () => {
    if (!validSlug(slug)) return;
    const { data } = await getEventDetail(slug);
    return mediaUrl(data?.thumbnail);
  };

  return <VideoCard {...props} href={`/videos/${slug}`} refreshThumbnail={refreshThumbnail} />;
}
