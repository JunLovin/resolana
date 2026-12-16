import { createHash } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIRECTORY = '.cache';

export async function download(url: string): Promise<ArrayBuffer | undefined> {
  const file = join(DIRECTORY, createHash('sha256').update(url).digest('hex'));
  const cached = await openAsBlob(file)
    .then((blob) => blob.arrayBuffer())
    .catch(() => undefined);
  if (cached) return cached;

  const response = await fetch(url);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${url} answered ${response.status}: ${await response.text()}`);

  const bytes = await response.arrayBuffer();
  await mkdir(DIRECTORY, { recursive: true });
  await writeFile(`${file}.partial`, new Uint8Array(bytes));
  await rename(`${file}.partial`, file);
  return bytes;
}
