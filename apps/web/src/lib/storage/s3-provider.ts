import {
  S3Client,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv, type AppEnv } from "@/lib/config/env";
import {
  MULTIPART_CHUNK_SIZE,
  computePartCount,
  type CompletedPartInput,
  type MultipartInitResult,
  type StorageProvider,
} from "@/lib/storage/types";

export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(env: AppEnv = getEnv()) {
    this.bucket = env.s3Bucket;
    this.client = new S3Client({
      region: env.s3Region,
      endpoint: env.s3Endpoint,
      forcePathStyle: env.s3ForcePathStyle,
      credentials: {
        accessKeyId: env.s3AccessKeyId,
        secretAccessKey: env.s3SecretAccessKey,
      },
    });
  }

  async initMultipart(params: {
    objectKey: string;
    contentType: string;
    fileSizeBytes: number;
  }): Promise<MultipartInitResult> {
    const created = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        ContentType: params.contentType || "video/mp4",
      })
    );
    if (!created.UploadId) {
      throw new Error("S3 CreateMultipartUpload did not return UploadId");
    }

    const totalParts = computePartCount(params.fileSizeBytes);
    const parts: Array<{ partNumber: number; presignedUrl: string }> = [];

    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      const url = await getSignedUrl(
        this.client,
        new UploadPartCommand({
          Bucket: this.bucket,
          Key: params.objectKey,
          UploadId: created.UploadId,
          PartNumber: partNumber,
        }),
        { expiresIn: 3600 }
      );
      parts.push({ partNumber, presignedUrl: url });
    }

    return {
      uploadId: created.UploadId,
      objectKey: params.objectKey,
      partSizeBytes: MULTIPART_CHUNK_SIZE,
      parts,
    };
  }

  async completeMultipart(params: {
    objectKey: string;
    uploadId: string;
    parts: CompletedPartInput[];
  }): Promise<void> {
    const sorted = [...params.parts]
      .sort((a, b) => a.partNumber - b.partNumber)
      .map((p) => ({ PartNumber: p.partNumber, ETag: p.etag }));

    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        UploadId: params.uploadId,
        MultipartUpload: { Parts: sorted },
      })
    );
  }

  async abortMultipart(params: { objectKey: string; uploadId: string }): Promise<void> {
    await this.client.send(
      new AbortMultipartUploadCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        UploadId: params.uploadId,
      })
    );
  }

  async getSignedDownloadUrl(params: {
    objectKey: string;
    downloadFileName?: string;
    expiresInSeconds?: number;
  }): Promise<string> {
    const disposition = params.downloadFileName
      ? `attachment; filename="${params.downloadFileName.replace(/"/g, "")}"`
      : undefined;

    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        ResponseContentDisposition: disposition,
      }),
      { expiresIn: params.expiresInSeconds ?? 900 }
    );
  }

  async getObjectRange(params: { objectKey: string; rangeHeader?: string | null }) {
    const output = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        Range: params.rangeHeader || undefined,
      })
    );

    const webStream = output.Body ? (output.Body.transformToWebStream() as ReadableStream<Uint8Array>) : null;
    return {
      body: webStream,
      contentType: output.ContentType || "video/mp4",
      contentLength: output.ContentLength || 0,
      contentRange: output.ContentRange,
      status: (output.ContentRange ? 206 : 200) as 200 | 206,
    };
  }
}

export function createStorageProvider(env: AppEnv = getEnv()): StorageProvider {
  return new S3StorageProvider(env);
}
