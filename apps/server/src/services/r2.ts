import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";

const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${env.r2.accountId}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: env.r2.accessKeyId,
    secretAccessKey: env.r2.secretAccessKey,
  },
});

export async function getPresignedPutUrl(
  key: string,
  contentType: string,
  maxSize?: number
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: env.r2.bucketName,
    Key: key,
    ContentType: contentType,
    ...(maxSize ? { ContentLength: maxSize } : {}),
  });
  return getSignedUrl(s3, command, { expiresIn: 300 }); // 5 minutes
}

export async function headObject(key: string) {
  const command = new HeadObjectCommand({
    Bucket: env.r2.bucketName,
    Key: key,
  });
  return s3.send(command);
}

export async function deleteObject(key: string): Promise<void> {
  const command = new DeleteObjectCommand({
    Bucket: env.r2.bucketName,
    Key: key,
  });
  await s3.send(command);
}

export async function putObject(key: string, body: string, contentType: string): Promise<void> {
  const command = new PutObjectCommand({
    Bucket: env.r2.bucketName,
    Key: key,
    Body: body,
    ContentType: contentType,
    CacheControl: "no-cache",
  });
  await s3.send(command);
}

export async function getObject(key: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: env.r2.bucketName,
    Key: key,
  });
  const response = await s3.send(command);
  return await response.Body!.transformToString("utf-8");
}

export function getPublicUrl(key: string): string {
  return `${env.r2.publicUrl}/${key}`;
}
