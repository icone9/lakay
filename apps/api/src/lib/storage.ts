/** Where photo bytes live. R2 on Workers, a local folder on Node. */
export type Storage = {
  put(key: string, body: ArrayBuffer, contentType: string): Promise<void>;
  get(
    key: string,
  ): Promise<{ body: ReadableStream | ArrayBuffer; contentType: string } | null>;
};

/**
 * The slice of Cloudflare's R2Bucket this app uses. Declared here rather than taken
 * from @cloudflare/workers-types so packages that only import the API's *types* (the
 * mobile app) don't need the Workers globals.
 */
export type PhotoBucket = {
  put(
    key: string,
    value: ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{
    body: ReadableStream;
    httpMetadata?: { contentType?: string };
  } | null>;
};

export function r2Storage(bucket: PhotoBucket): Storage {
  return {
    async put(key, body, contentType) {
      await bucket.put(key, body, { httpMetadata: { contentType } });
    },
    async get(key) {
      const object = await bucket.get(key);
      if (!object) return null;
      return {
        body: object.body,
        contentType: object.httpMetadata?.contentType ?? "image/jpeg",
      };
    },
  };
}
