import { GalleryShell } from "@/components/gallery/GalleryShell";

export default async function ClientGalleryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <GalleryShell slug={slug} />;
}
