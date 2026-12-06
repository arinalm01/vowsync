export interface StreamIngestResult {
  streamVideoId: string | null;
  hlsPlaybackUrl: string | null;
  thumbnailUrl: string | null;
  uploadStatus: "processing" | "ready";
}

export interface StreamProvider {
  ingestClip(params: {
    clipId: string;
    objectKey: string;
    fileName: string;
  }): Promise<StreamIngestResult>;
}
