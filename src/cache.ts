import { createHash } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function download(
  url: string,
  directory = '.cache',
): Promise<ArrayBuffer | undefined> {
  const file = join(directory, createHash('sha256').update(url).digest('hex'));
  const cached = await read(file);
  if (cached) return cached;

  const response = await fetch(url);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${url} answered ${response.status}: ${await response.text()}`);

  const bytes = await response.arrayBuffer();
  await mkdir(directory, { recursive: true });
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
