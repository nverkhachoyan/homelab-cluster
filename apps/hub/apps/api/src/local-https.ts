import https from "node:https";

const TIMEOUT_MS = 8_000;

export class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export interface LocalHttpsOptions {
  certificateName: string;
  headers?: Record<string, string>;
}

export function getLocalJson<T>(url: URL, options: LocalHttpsOptions): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        headers: { Accept: "application/json", ...options.headers },
        servername: options.certificateName,
        allowPartialTrustChain: true,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      async (response) => {
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of response) chunks.push(chunk as Buffer);
          if (response.statusCode !== 200) throw new HttpStatusError(response.statusCode ?? 0);
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as T);
        } catch (err) {
          reject(err);
        }
      },
    );
    request.on("error", reject);
  });
}
