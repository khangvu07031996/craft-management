import { createSiloClient, publicObjectUrl, siloConfig } from '../config/silo';

const client = createSiloClient();
let ready = false;

const publicReadPolicy = () =>
  JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { AWS: ['*'] },
        Action: ['s3:GetObject'],
        Resource: [`arn:aws:s3:::${siloConfig.bucket}/*`],
      },
    ],
  });

export const isSiloReady = (): boolean => ready;

export const ensureSiloBucket = async (): Promise<void> => {
  const exists = await client.bucketExists(siloConfig.bucket);
  if (!exists) {
    await client.makeBucket(siloConfig.bucket);
  }
  await client.setBucketPolicy(siloConfig.bucket, publicReadPolicy());
  ready = true;
};

export const putMediaObject = async (
  objectKey: string,
  buffer: Buffer,
  mimeType: string
): Promise<string> => {
  await client.putObject(siloConfig.bucket, objectKey, buffer, buffer.length, {
    'Content-Type': mimeType,
  });
  return publicObjectUrl(objectKey);
};

export const removeMediaObject = async (objectKey: string): Promise<void> => {
  await client.removeObject(siloConfig.bucket, objectKey);
};
