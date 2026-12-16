import { createHash } from 'node:crypto';
import { mkdirSync, openAsBlob } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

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

  const response = await fetch(url);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${url} answered ${response.status}: ${await response.text()}`);

  const bytes = await response.arrayBuffer();
  await writeFile(`${file}.partial`, new Uint8Array(bytes));
  await rename(`${file}.partial`, file);
  return bytes;
}

async function read(file: string) {
  try {
    return await (await openAsBlob(file)).arrayBuffer();
  } catch {
    return undefined;
  }
}
