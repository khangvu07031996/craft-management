import { Client } from 'minio';

const parseEndpoint = (endpoint: string) => {
  const url = new URL(endpoint);
  return {
    endPoint: url.hostname,
    port: url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80,
    useSSL: url.protocol === 'https:',
  };
};

export const siloConfig = {
  endpoint: process.env.SILO_ENDPOINT || 'http://localhost:9000',
  accessKey: process.env.SILO_ACCESS_KEY || process.env.SILO_ROOT_USER || 'siloadmin',
  secretKey: process.env.SILO_SECRET_KEY || process.env.SILO_ROOT_PASSWORD || 'siloadmin-local-dev',
  bucket: process.env.SILO_BUCKET || 'craft-media',
  publicUrl: (process.env.SILO_PUBLIC_URL || 'http://localhost:9000').replace(/\/$/, ''),
};

export const createSiloClient = (): Client => {
  const parsed = parseEndpoint(siloConfig.endpoint);
  return new Client({
    endPoint: parsed.endPoint,
    port: parsed.port,
    useSSL: parsed.useSSL,
    accessKey: siloConfig.accessKey,
    secretKey: siloConfig.secretKey,
  });
};

export const publicObjectUrl = (objectKey: string): string =>
  `${siloConfig.publicUrl}/${siloConfig.bucket}/${objectKey}`;
