import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const USAGE = `Usage: pnpm record --browser=<path to Chrome, Edge or Brave> [--city=quito] [--day=0..3]
  [--size=1920x1080] [--step=<minutes per frame>] [--fps=30] [--out=data/<city>.mp4]`;
const { values } = parseArgs({
  options: {
    browser: { type: 'string', default: process.env.CHROME },
    city: { type: 'string', default: 'quito' },
    day: { type: 'string', default: '3' },
    size: { type: 'string', default: '1920x1080' },
    step: { type: 'string', default: '1' },
    fps: { type: 'string', default: '30' },
    out: { type: 'string' },
  },
});
const [width, height] = (values.size ?? '').split('x').map(Number);
const output = values.out ?? `data/${values.city}.mp4`;
if (!values.browser || !(width > 0 && height > 0)) {
  console.error(USAGE);
  process.exit(1);
}

const server = await createServer({ logLevel: 'error', server: { port: 0 } });
await server.listen();
const profile = await mkdtemp(join(tmpdir(), 'resolana-'));
const browser = spawn(
  values.browser,
  [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    `--window-size=${width},${height}`,
  ],
  { stdio: 'ignore' },
);

try {
  const page = await connect(await debuggingPort(profile));
  await page.send('Page.enable');
  await page.send('Page.setLifecycleEventsEnabled', { enabled: true });
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.send('Page.navigate', {
    url: `${server.resolvedUrls?.local[0]}?ciudad=${values.city}`,
  });
  await page.until('networkIdle');
  await page.poll(`document.getElementById('roof-count').textContent !== ''`);

  await page.run(`document.getElementById('start-day').click()`);
  await page.poll(`!document.getElementById('day-controls').hidden`);
  await page.run(`document.getElementById('play').click()`);
  await page.run(`document.querySelector('input[name=date][value="${values.day}"]').click()`);
  await page.run(`globalThis.showMinute = (at) => {
    const slider = document.getElementById('minute');
    slider.value = at;
    slider.dispatchEvent(new Event('input'));
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }`);
  const slider = `document.getElementById('minute')`;
  const [first, last] = (await page.run(`[${slider}.min, ${slider}.max].map(Number)`)) as number[];

  const encoder = spawn(
    'ffmpeg',
    `-y -loglevel error -f image2pipe -framerate ${values.fps} -i - -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart`
      .split(' ')
      .concat(output),
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const step = Number(values.step);
  for (let at = first; at <= last; at += step) {
    await page.run(`showMinute(${at})`);
    const { data = '' } = await page.send('Page.captureScreenshot', { format: 'png' });
    if (!encoder.stdin.write(Buffer.from(data, 'base64'))) {
      await new Promise((drained) => encoder.stdin.once('drain', drained));
    }
    process.stdout.write(`\r${Math.round(((at - first) / (last - first)) * 100)}%`);
  }
  encoder.stdin.end();
  await new Promise((done) => encoder.once('close', done));
  console.log(`\n${output}`);
} finally {
  if (browser.kill()) await new Promise((exited) => browser.once('exit', exited));
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}

async function debuggingPort(profile: string) {
  for (;;) {
    const port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    if (port) return Number(port.split('\n')[0]);
    await sleep(100);
  }
}

async function connect(port: number) {
  const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  const target = targets.find((candidate) => candidate.type === 'page');
  if (!target) throw new Error('The browser opened no page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((open) => socket.addEventListener('open', open, { once: true }));

  let id = 0;
  const pending = new Map<number, (message: Message) => void>();
  const listeners = new Set<(message: Message) => void>();
  socket.addEventListener('message', ({ data }) => {
    const message: Message = JSON.parse(String(data));
    if (message.id) pending.get(message.id)?.(message);
    else for (const listener of listeners) listener(message);
  });

  const send = (method: string, params = {}) =>
    new Promise<Result>((resolve, reject) => {
      pending.set(++id, ({ result, error }) =>
        error ? reject(new Error(`${method}: ${error.message}`)) : resolve(result ?? {}),
      );
      socket.send(JSON.stringify({ id, method, params }));
    });

  const run = async (expression: string) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? expression);
    return result?.value;
  };

  return {
    send,
    run,
    until: (event: string) =>
      new Promise<void>((done) => {
        const listener = ({ method, params }: Message) => {
          if (method !== 'Page.lifecycleEvent' || params?.name !== event) return;
          listeners.delete(listener);
          done();
        };
        listeners.add(listener);
      }),
    poll: async (expression: string) => {
      while (!(await run(expression))) await sleep(200);
    },
  };
}

type Message = {
  id?: number;
  method?: string;
  params?: { name?: string };
  result?: Result;
  error?: { message: string };
};

type Result = {
  data?: string;
  result?: { value?: unknown };
  exceptionDetails?: { exception?: { description?: string } };
};
