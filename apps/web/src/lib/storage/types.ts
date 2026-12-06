export const MULTIPART_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB

export interface MultipartInitResult {
  uploadId: string;
  objectKey: string;
  partSizeBytes: number;
  parts: Array<{ partNumber: number; presignedUrl: string }>;
}

export interface CompletedPartInput {
  partNumber: number;
  etag: string;
}

export interface StorageProvider {
  initMultipart(params: {
    objectKey: string;
    contentType: string;
    fileSizeBytes: number;
  }): Promise<MultipartInitResult>;

  completeMultipart(params: {
    objectKey: string;
    uploadId: string;
    parts: CompletedPartInput[];
  }): Promise<void>;

  abortMultipart(params: { objectKey: string; uploadId: string }): Promise<void>;

  getSignedDownloadUrl(params: {
    objectKey: string;
    downloadFileName?: string;
    expiresInSeconds?: number;
  }): Promise<string>;

  getObjectRange(params: {
    objectKey: string;
    rangeHeader?: string | null;
  }): Promise<{
    body: ReadableStream<Uint8Array> | null;
    contentType: string;
    contentLength: number;
    contentRange?: string;
    status: 200 | 206;
  }>;
}

export function computePartCount(fileSizeBytes: number): number {
  if (fileSizeBytes <= 0) return 1;
  return Math.max(1, Math.ceil(fileSizeBytes / MULTIPART_CHUNK_SIZE));
}
