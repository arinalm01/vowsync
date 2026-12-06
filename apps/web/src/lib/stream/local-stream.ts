import type { StreamIngestResult, StreamProvider } from "@/lib/stream/types";

export class LocalStreamProvider implements StreamProvider {
  async ingestClip(params: {
    clipId: string;
    objectKey: string;
    fileName: string;
  }): Promise<StreamIngestResult> {
    return {
      streamVideoId: null,
      hlsPlaybackUrl: `/api/media/${params.clipId}/stream`,
      thumbnailUrl: null,
      uploadStatus: "ready",
    };
  }
}
