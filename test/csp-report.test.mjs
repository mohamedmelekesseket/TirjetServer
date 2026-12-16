// Tests for the CSP report proxy route (client/app/api/csp-report/report/route.ts)
// and the Express backend route (server/routes/csp.routes.js).
//
// Run from the server directory:  node test/csp-report.test.mjs
//
// Covers:
//  1. Production missing INTERNAL_API_KEY -> HTTP 500 caused specifically by the
//     missing secret (valid HTTPS API_URL), with zero backend requests.
//  2. Backend timeout -> HTTP 504. The Express route handler is replaced
//     in-memory with an async delayed wrapper (the original handler is not
//     async, so a synchronous delay would return immediately); the original
//     handle is restored afterwards.

import express from 'express';
import { register } from 'node:module';
import cspRoutes from '../routes/csp.routes.js';
import categoryRoutes from '../routes/Category.routes.js';

// Let plain Node resolve the Next.js 'next/server' import inside route.ts
register('./loader-next-server.mjs', import.meta.url);

const ROUTE_MODULE = '../../client/app/api/csp-report/report/route.ts';
const CSP_BODY = JSON.stringify({
  'csp-report': {
    'document-uri': 'https://www.tirjet.com/page?token=abc123#frag',
    'violated-directive': 'script-src',
    'blocked-uri': 'https://evil.example.com/x.js?stolen=1#f',
    disposition: 'report',
  },
});

const savedEnv = { ...process.env };
function restoreEnv() {
  for (const k of Object.keys(process.env)) {
    if (!(k in savedEnv)) delete process.env[k];
  }
  Object.assign(process.env, savedEnv);
}

let failures = 0;
function check(name, cond, extra = '') {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL  ${name} ${extra}`);
  }
}

// ---------------------------------------------------------------------------
// Test 1: production mode, valid HTTPS API_URL, INTERNAL_API_KEY missing.
// Expect 500 caused specifically by the missing key, and no fetch attempted.
// ---------------------------------------------------------------------------
async function testMissingSecret() {
  console.log('Test 1: production missing INTERNAL_API_KEY');

  process.env.NODE_ENV = 'production';
  process.env.API_URL = 'https://api.csp-test.invalid'; // valid HTTPS, passes URL validation
  delete process.env.INTERNAL_API_KEY;
  delete process.env.NEXT_PUBLIC_API_URL;

  const { POST } = await import(ROUTE_MODULE);

  // Spy on fetch: any backend request would be recorded here.
  let fetchCalls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (...args) => {
    fetchCalls++;
    return realFetch(...args);
  };

  // Spy on console.error to prove WHICH config check failed.
  const errors = [];
  const realError = console.error;
  console.error = (...args) => errors.push(args.map(String).join(' '));

  try {
    const req = new Request('http://localhost/api/csp-report/report', {
      method: 'POST',
      headers: { 'content-type': 'application/csp-report' },
      body: CSP_BODY,
    });
    const res = await POST(req);
    const body = await res.json();

    check('status is 500', res.status === 500, `got ${res.status}`);
    check('no backend request was made', fetchCalls === 0, `fetch called ${fetchCalls}x`);
    check(
      '500 is caused by missing INTERNAL_API_KEY',
      errors.some((m) => m.includes('INTERNAL_API_KEY')),
      `console.error was: ${JSON.stringify(errors)}`
    );
    check('response is generic config error', body.message === 'Server configuration error');
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
}

// ---------------------------------------------------------------------------
// Test 2: backend timeout -> 504.
// Replace the (non-async) Express route handler in-memory with an async
// wrapper that delays past BACKEND_TIMEOUT (10s), then restore it.
// ---------------------------------------------------------------------------
async function testBackendTimeout() {
  console.log('Test 2: backend timeout returns 504 (~10s)');

  process.env.NODE_ENV = 'development';
  delete process.env.API_URL;
  delete process.env.NEXT_PUBLIC_API_URL;
  process.env.INTERNAL_API_KEY = 'test-secret';

  // --- Patch the Express route handler in-memory ---
  const layer = cspRoutes.stack.find(
    (l) => l.route && l.route.methods && l.route.methods.post
  );
  if (!layer) throw new Error('CSP /report route layer not found');
  const routeStack = layer.route.stack;
  const last = routeStack.length - 1;
  const originalHandle = routeStack[last].handle;

  const DELAY_MS = 15000; // > BACKEND_TIMEOUT (10000)
  routeStack[last].handle = async function delayedHandler(req, res, next) {
    await new Promise((r) => setTimeout(r, DELAY_MS));
    return originalHandle(req, res, next);
  };

  const app = express();
  app.use('/api/csp-report', cspRoutes);
  // Mirror production error mapping for oversized bodies
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ message: 'Payload too large' });
    }
    res.status(err.status || 500).json({ message: 'Server error' });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  process.env.API_URL = `http://localhost:${port}`;

  const { POST } = await import(ROUTE_MODULE);

  try {
    const req = new Request('http://localhost/api/csp-report/report', {
      method: 'POST',
      headers: { 'content-type': 'application/csp-report' },
      body: CSP_BODY,
    });
    const start = Date.now();
    const res = await POST(req);
    const elapsed = Date.now() - start;
    const body = await res.json();

    check('status is 504', res.status === 504, `got ${res.status}`);
    check('aborted near backend timeout', elapsed >= 9000 && elapsed < 14000, `${elapsed}ms`);
    check('body says Backend timeout', body.message === 'Backend timeout', JSON.stringify(body));
  } finally {
    // Restore the original (non-async) handler and shut down the server
    routeStack[last].handle = originalHandle;
    await new Promise((r) => server.close(r));
  }
}

// ---------------------------------------------------------------------------
// Test 3: stalled request body -> 408, no partial data forwarded.
// A ReadableStream that emits one chunk then never finishes must produce
// 408 after STREAM_READ_TIMEOUT, and fetch must never be called.
// ---------------------------------------------------------------------------
async function testStreamTimeout() {
  console.log('Test 3: stalled body stream returns 408 (~10s)');

  process.env.NODE_ENV = 'development';
  process.env.API_URL = 'https://api.csp-test.invalid';
  process.env.INTERNAL_API_KEY = 'test-secret';

  const { POST } = await import(ROUTE_MODULE);

  let fetchCalls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (...args) => {
    fetchCalls++;
    return realFetch(...args);
  };

  // Stream that yields a partial chunk then stalls forever
  const encoder = new TextEncoder();
  const stalled = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('{"csp-report":{'));
      // never close, never enqueue again
    },
  });

  try {
    const req = new Request('http://localhost/api/csp-report/report', {
      method: 'POST',
      headers: {
        'content-type': 'application/csp-report',
        // no content-length so the stream path is exercised
      },
      body: stalled,
      // @ts-ignore duplex required for streaming request bodies in Node
      duplex: 'half',
    });
    const start = Date.now();
    const res = await POST(req);
    const elapsed = Date.now() - start;
    const body = await res.json();

    check('status is 408', res.status === 408, `got ${res.status}`);
    check('timed out near stream timeout', elapsed >= 9000 && elapsed < 14000, `${elapsed}ms`);
    check('no partial data forwarded', fetchCalls === 0, `fetch called ${fetchCalls}x`);
    check('body says Request timeout', body.message === 'Request timeout', JSON.stringify(body));
  } finally {
    globalThis.fetch = realFetch;
  }
}

// ---------------------------------------------------------------------------
// Test 4: Category mutations require authentication (regression test for the
// previously unauthenticated category admin routes). protect rejects before
// any controller/DB access, so no MongoDB is needed.
// ---------------------------------------------------------------------------
async function testCategoryAuth() {
  console.log('Test 4: category mutations require auth');

  const app = express();
  app.use(express.json());
  app.use('/api/categories', categoryRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api/categories`;

  try {
    const cases = [
      ['POST', '/'],
      ['PUT', '/507f1f77bcf86cd799439011'],
      ['DELETE', '/507f1f77bcf86cd799439011'],
      ['POST', '/seed/defaults'],
      ['POST', '/507f1f77bcf86cd799439011/subcategories'],
    ];
    for (const [method, path] of cases) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : '{}',
      });
      check(`${method} ${path} -> 401`, res.status === 401, `got ${res.status}`);
    }

    // Forged/expired token must also be rejected
    const res = await fetch(`${base}/`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer invalid.token.here',
      },
      body: '{}',
    });
    check('POST / with forged token -> 401', res.status === 401, `got ${res.status}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

// ---------------------------------------------------------------------------
// Test 5: happy path — valid report -> backend 204 -> proxy returns 204
// (regression test for the null-body Response constructor crash).
// ---------------------------------------------------------------------------
async function testHappyPath204() {
  console.log('Test 5: valid report returns 204 end-to-end');

  process.env.NODE_ENV = 'development';
  delete process.env.API_URL;
  delete process.env.NEXT_PUBLIC_API_URL;
  process.env.INTERNAL_API_KEY = 'test-secret';

  const app = express();
  app.use('/api/csp-report', cspRoutes);
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ message: 'Payload too large' });
    }
    res.status(err.status || 500).json({ message: 'Server error' });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  process.env.API_URL = `http://localhost:${port}`;

  const { POST } = await import(ROUTE_MODULE);

  // Capture the backend log line to verify sanitization
  const logs = [];
  const realLog = console.log;
  console.log = (...args) => logs.push(args.map(String).join(' '));

  let res;
  try {
    const req = new Request('http://localhost/api/csp-report/report', {
      method: 'POST',
      headers: { 'content-type': 'application/csp-report' },
      body: CSP_BODY,
    });
    res = await POST(req);
  } finally {
    console.log = realLog;
  }

  check('status is 204', res.status === 204, `got ${res.status}`);
  const logLine = logs.find((l) => l.startsWith('CSP report:'));
  check('single sanitized log line emitted', !!logLine, JSON.stringify(logs));
  check(
    'query strings stripped from logged URIs',
    !!logLine &&
      !logLine.includes('token=abc123') &&
      !logLine.includes('stolen=1') &&
      logLine.includes('https://www.tirjet.com/page'),
    logLine
  );

  await new Promise((r) => server.close(r));
}

// ---------------------------------------------------------------------------
(async () => {
  try {
    await testMissingSecret();
    await testBackendTimeout();
    await testStreamTimeout();
    await testCategoryAuth();
    await testHappyPath204();
  } catch (err) {
    failures++;
    console.error('Test harness error:', err);
  } finally {
    restoreEnv();
  }
  console.log(failures === 0 ? '\nAll tests passed.' : `\n${failures} check(s) FAILED.`);
  process.exitCode = failures === 0 ? 0 : 1;
})();
