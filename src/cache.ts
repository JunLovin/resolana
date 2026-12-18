import { createHash } from 'node:crypto';
import { mkdirSync, openAsBlob } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ATTEMPTS = 4;
const FIRST_RETRY = 500;

export function cacheFile(key: string, extension = '', directory = '.cache') {
  mkdirSync(directory, { recursive: true });
  return join(directory, `${createHash('sha256').update(key).digest('hex')}${extension}`);
}

export async function download(
  url: string,
  directory = '.cache',
): Promise<ArrayBuffer | undefined> {
  const file = cacheFile(url, '', directory);
  const cached = await read(file);
  if (cached) return cached;

  const response = await fetchPatiently(url);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${url} answered ${response.status}: ${await response.text()}`);

  const bytes = await response.arrayBuffer();
  await writeFile(`${file}.partial`, new Uint8Array(bytes));
  await rename(`${file}.partial`, file);
  return bytes;
}

async function fetchPatiently(url: string) {
  for (let attempt = 1; ; attempt++) {
    const last = attempt === ATTEMPTS;
    try {
      const response = await fetch(url);
      if (last || (response.status !== 429 && response.status < 500)) return response;
      await response.body?.cancel();
    } catch (error) {
      if (last) throw error;
    }
    await sleep(FIRST_RETRY * 2 ** (attempt - 1));
  }
}

async function read(file: string) {
  try {
    return await (await openAsBlob(file)).arrayBuffer();
  } catch {
    return undefined;
  }
}
