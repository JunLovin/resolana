import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { download } from './cache.ts';

const requests: string[] = [];
const server = createServer((request, response) => {
  requests.push(request.url ?? '');
  response.statusCode = request.url === '/missing' ? 404 : 200;
  response.end(request.url === '/missing' ? '' : 'elevation');
}).listen(0);
await once(server, 'listening');
const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
const directory = await mkdtemp(join(tmpdir(), 'resolana-'));

after(async () => {
  server.close();
  await rm(directory, { recursive: true });
});

test('downloads once, then answers from disk', async () => {
  const first = await download(`${origin}/tile`, directory);
  const second = await download(`${origin}/tile`, directory);
  assert.equal(new TextDecoder().decode(first), 'elevation');
  assert.equal(new TextDecoder().decode(second), 'elevation');
  assert.deepEqual(
    requests.filter((url) => url === '/tile'),
    ['/tile'],
  );
});

test('answers nothing for what the server does not have', async () => {
  assert.equal(await download(`${origin}/missing`, directory), undefined);
});
