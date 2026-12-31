import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(url, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      await new Promise((r) => setTimeout(r, 80));
    }
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test('real server serves /api/health, 404s unknown /api/* routes, and serves index.html shell', async () => {
  const port = await getFreePort();
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    const base = `http://127.0.0.1:${port}`;
    const healthRes = await waitForHealth(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { status: 'ok', app: 'SunRise' });
    assert.equal(healthRes.headers.get('x-powered-by'), null);

    const missingApi = await fetch(`${base}/api/not-a-real-endpoint`);
    assert.equal(missingApi.status, 404);
    assert.deepEqual(await missingApi.json(), { error: 'Not found' });

    const rootRes = await fetch(`${base}/`);
    assert.equal(rootRes.status, 200);
    const html = await rootRes.text();
    assert.match(html, /<!doctype html>/i);
  } finally {
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
  }
});
