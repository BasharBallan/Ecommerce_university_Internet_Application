/**
 * MIXED & RANDOMLY INTERLEAVED 500-REQUEST BENCHMARK
 * Dispatches heterogeneous API requests (Products, gRPC cache-bypass, Auth Login/Signup/Sessions,
 * Orders creation & lookup, Health) in unbiased Fisher-Yates randomized order across Nginx least_conn.
 *
 * Usage:
 *   node benchmarks/run_mixed_load_500.js [totalRequests=500] [concurrency=8]
 * Example:
 *   node benchmarks/run_mixed_load_500.js 500 8
 */

const http = require('http');

const TOTAL_REQUESTS = Math.max(20, parseInt(process.argv[2] || '500', 10));
const CONCURRENCY = Math.max(1, parseInt(process.argv[3] || '8', 10));
const GATEWAY_HOST = 'localhost';
const GATEWAY_PORT = 8000;
const INVENTORY_HOST = 'localhost';
const INVENTORY_PORT = 8001;

const RUN_ID = Date.now().toString(36);
const agent = new http.Agent({ keepAlive: true, maxSockets: CONCURRENCY + 8 });

/**
 * Execute an HTTP request and measure status, latency, and serving backend replica.
 */
function requestJson({ host, port, method = 'GET', path, headers = {}, body = null, timeout = 15000 }) {
  return new Promise((resolve) => {
    const start = Date.now();
    const payloadStr = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers,
    };
    if (payloadStr) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payloadStr);
    }

    const req = http.request(
      {
        host,
        port,
        path,
        method,
        headers: reqHeaders,
        agent: host === GATEWAY_HOST ? agent : undefined,
        timeout,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const durationMs = Date.now() - start;
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch (_) {
            json = null;
          }
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            statusCode: res.statusCode,
            durationMs,
            servedBy: res.headers['x-served-by'] || 'unknown',
            correlationId: res.headers['x-correlation-id'] || headers['X-Correlation-ID'] || '',
            cacheHeader: res.headers['x-cache'] || '',
            json,
            raw,
          });
        });
      }
    );

    req.on('error', (err) => {
      resolve({
        ok: false,
        statusCode: 0,
        durationMs: Date.now() - start,
        servedBy: 'unknown',
        correlationId: headers['X-Correlation-ID'] || '',
        error: err.message,
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });

    if (payloadStr) req.write(payloadStr);
    req.end();
  });
}

/**
 * Unbiased Fisher-Yates shuffle so request types are completely interleaved.
 */
function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Build the mixed 500-request workload matching realistic e-commerce traffic.
 * Note: AUTH_LOGIN defaults to 8 attempts out of 500 so it exercises real Login API
 * audits across replicas without violating the cluster's 10 req/15min brute-force limiter.
 */
function buildTaskPool(total, { productIds, tempProductId, userEmail, userPassword, token }) {
  const loginCount = Math.min(8, Math.max(1, Math.round(total * 0.016)));
  const orderCount = Math.max(2, Math.round(total * 0.02));
  const signupCount = Math.max(2, Math.round(total * 0.044));
  const grpcProductCount = Math.max(5, Math.round(total * 0.10));
  const cachedProductCount = Math.max(10, Math.round(total * 0.24));
  const sessionsCount = Math.max(5, Math.round(total * 0.12));
  const myOrdersCount = Math.max(5, Math.round(total * 0.12));
  const healthCount = Math.max(3, Math.round(total * 0.06));

  const allocated =
    loginCount +
    orderCount +
    signupCount +
    grpcProductCount +
    cachedProductCount +
    sessionsCount +
    myOrdersCount +
    healthCount;
  const listProductsCount = Math.max(1, total - allocated);

  const pool = [];
  const pushMany = (type, count, factory) => {
    for (let i = 0; i < count; i++) {
      pool.push({ type, buildRequest: factory(i) });
    }
  };

  pushMany('GET_PRODUCTS_LIST', listProductsCount, (i) => () => ({
    method: 'GET',
    path: `/api/v1/products?limit=10&page=${(i % 3) + 1}`,
  }));

  pushMany('GET_PRODUCT_CACHED', cachedProductCount, (i) => () => {
    const pid = productIds[i % productIds.length];
    return {
      method: 'GET',
      path: `/api/v1/products/${pid}`,
    };
  });

  pushMany('GET_PRODUCT_GRPC', grpcProductCount, (i) => () => {
    const pid = productIds[i % productIds.length];
    return {
      method: 'GET',
      path: `/api/v1/products/${pid}?no_cache=1`,
    };
  });

  pushMany('AUTH_LOGIN', loginCount, (i) => () => {
    // Include 2 intentional wrong-password probes out of 8 to test both 200 and 401 redaction paths
    const isWrongAttempt = i === 2 || i === 5;
    return {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: {
        email: userEmail,
        password: isWrongAttempt ? 'WrongBenchPass@999' : userPassword,
      },
      allowExpectedClientStatus: isWrongAttempt ? [401] : [],
    };
  });

  pushMany('AUTH_SIGNUP', signupCount, (i) => () => ({
    method: 'POST',
    path: '/api/v1/auth/signup',
    body: {
      name: `Mix Bench ${RUN_ID} ${i}`,
      email: `mix.signup.${RUN_ID}.${i}@gmail.com`,
      password: userPassword,
      confirmPassword: userPassword,
    },
  }));

  pushMany('AUTH_SESSIONS', sessionsCount, () => () => ({
    method: 'GET',
    path: '/api/v1/auth/sessions',
    headers: { Authorization: `Bearer ${token}` },
  }));

  pushMany('CREATE_ORDER', orderCount, () => () => ({
    method: 'POST',
    path: '/api/v1/orders',
    headers: { Authorization: `Bearer ${token}` },
    body: {
      orderItems: [{ product: String(tempProductId), quantity: 1 }],
    },
  }));

  pushMany('GET_MY_ORDERS', myOrdersCount, () => () => ({
    method: 'GET',
    path: '/api/v1/orders/my-orders',
    headers: { Authorization: `Bearer ${token}` },
  }));

  pushMany('HEALTH_CHECK', healthCount, () => () => ({
    method: 'GET',
    path: '/health',
  }));

  return shuffleInPlace(pool).slice(0, total);
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main() {
  console.log('\n' + '='.repeat(92));
  console.log('   🚀 MIXED & RANDOMLY INTERLEAVED 500-REQUEST LOAD DISTRIBUTION BENCHMARK');
  console.log('='.repeat(92));
  console.log(`   Run ID       : ${RUN_ID}`);
  console.log(`   Total Reqs   : ${TOTAL_REQUESTS}`);
  console.log(`   Concurrency  : ${CONCURRENCY} parallel workers pulling from 1 shuffled queue\n`);

  // 1. Setup: health check, catalog IDs, dedicated test product, benchmark user + token
  const healthRes = await requestJson({ host: GATEWAY_HOST, port: GATEWAY_PORT, path: '/health' });
  if (!healthRes.ok) {
    console.error('❌ Gateway health check failed:', healthRes.statusCode, healthRes.error || healthRes.raw);
    process.exit(1);
  }

  const prodListRes = await requestJson({
    host: GATEWAY_HOST,
    port: GATEWAY_PORT,
    path: '/api/v1/products?limit=15',
  });
  const catalog = (prodListRes.json && (prodListRes.json.data || prodListRes.json.products)) || [];
  const productIds = catalog.map((p) => String(p.id || p._id)).filter(Boolean);
  if (!productIds.length) productIds.push('371');

  const userPassword = 'BenchPass@2026!';
  const userEmail = `mix.bench.${RUN_ID}@gmail.com`;
  const signupRes = await requestJson({
    host: GATEWAY_HOST,
    port: GATEWAY_PORT,
    method: 'POST',
    path: '/api/v1/auth/signup',
    body: {
      name: `Mix Benchmark ${RUN_ID}`,
      email: userEmail,
      password: userPassword,
      confirmPassword: userPassword,
    },
  });
  const token = signupRes.json && signupRes.json.token;
  if (!token) {
    console.error('❌ Failed to create setup benchmark user:', signupRes.statusCode, signupRes.raw);
    process.exit(1);
  }

  // Create an isolated product in Laravel MySQL with plenty of stock for CREATE_ORDER requests
  const tempProductRes = await requestJson({
    host: INVENTORY_HOST,
    port: INVENTORY_PORT,
    method: 'POST',
    path: '/api/products',
    body: {
      title: `Mixed Load Test Item ${RUN_ID}`,
      slug: `mixed-load-item-${RUN_ID}`,
      description: 'Temporary product created by 500 mixed load benchmark',
      quantity: TOTAL_REQUESTS + 50,
      price: 15.0,
      category: 'Beverages',
      image_cover: 'https://images.unsplash.com/photo-1542838132-92c53300491e',
    },
  });
  const tempProductId = tempProductRes.json && tempProductRes.json.data && tempProductRes.json.data.id;
  if (!tempProductId) {
    console.error('❌ Failed to create temporary inventory product:', tempProductRes.statusCode, tempProductRes.raw);
    process.exit(1);
  }

  console.log(`✔ Setup complete | Catalog sample IDs: [${productIds.slice(0, 5).join(', ')}] | Temp order product ID: ${tempProductId}\n`);

  // 2. Build & Fisher-Yates shuffle the mixed queue
  const tasks = buildTaskPool(TOTAL_REQUESTS, {
    productIds,
    tempProductId,
    userEmail,
    userPassword,
    token,
  });

  // Measure interleaving (how often consecutive requests differ in endpoint type)
  let transitions = 0;
  for (let i = 1; i < tasks.length; i++) {
    if (tasks[i].type !== tasks[i - 1].type) transitions++;
  }
  const interleavePct = (((transitions) / Math.max(1, tasks.length - 1)) * 100).toFixed(1);
  console.log(`🔀 Queue Shuffled (Fisher-Yates): ${transitions}/${tasks.length - 1} adjacent type transitions (${interleavePct}% interleaved)\n`);

  const replicaCounts = { 'backend-1': 0, 'backend-2': 0, 'backend-3': 0, unknown: 0 };
  const statsByType = {};
  const executionLog = [];
  let cursor = 0;
  let completed = 0;
  const startWall = Date.now();

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= tasks.length) return;

      const task = tasks[idx];
      const spec = task.buildRequest();
      const corrId = `mix500-${RUN_ID}-${String(idx + 1).padStart(3, '0')}-${task.type.toLowerCase()}`;

      const res = await requestJson({
        host: GATEWAY_HOST,
        port: GATEWAY_PORT,
        method: spec.method,
        path: spec.path,
        headers: {
          ...(spec.headers || {}),
          'X-Correlation-ID': corrId,
        },
        body: spec.body || null,
      });

      const allowedExtras = spec.allowExpectedClientStatus || [];
      const isExpectedOk = res.ok || allowedExtras.includes(res.statusCode);

      if (!statsByType[task.type]) {
        statsByType[task.type] = { sent: 0, passed: 0, failed: 0, latencies: [], statuses: {} };
      }
      const st = statsByType[task.type];
      st.sent++;
      if (isExpectedOk) st.passed++;
      else st.failed++;
      st.latencies.push(res.durationMs);
      st.statuses[res.statusCode] = (st.statuses[res.statusCode] || 0) + 1;

      if (replicaCounts[res.servedBy] !== undefined) replicaCounts[res.servedBy]++;
      else replicaCounts[res.servedBy] = (replicaCounts[res.servedBy] || 0) + 1;

      executionLog[idx] = {
        seq: idx + 1,
        type: task.type,
        method: spec.method,
        status: res.statusCode,
        servedBy: res.servedBy,
        ms: res.durationMs,
        corrId,
      };

      completed++;
      if (completed % 50 === 0 || completed === tasks.length) {
        const pct = Math.round((completed / tasks.length) * 100);
        process.stdout.write(`   Progress: ${completed}/${tasks.length} (${pct}%) completed...\r`);
      }
    }
  }

  // 3. Execute across concurrent workers
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedSec = ((Date.now() - startWall) / 1000).toFixed(2);
  const rps = elapsedSec > 0 ? (tasks.length / Number(elapsedSec)).toFixed(1) : '0';

  // Wait briefly for RabbitMQ EmailWorker before cleaning up temp product
  await new Promise((r) => setTimeout(r, 4000));
  await requestJson({
    host: INVENTORY_HOST,
    port: INVENTORY_PORT,
    method: 'DELETE',
    path: `/api/products/${tempProductId}`,
  });
  agent.destroy();

  // 4. Print interleaved execution proof (first 25 requests in shuffled dispatch order)
  console.log('\n\n' + '-'.repeat(92));
  console.log('   🔀 INTERLEAVED EXECUTION ORDER PROOF (First 25 Dispatched Requests)');
  console.log('-'.repeat(92));
  executionLog.slice(0, 25).forEach((e) => {
    console.log(
      `   #${String(e.seq).padStart(3, '0')} | ${e.type.padEnd(20)} | ${e.method.padEnd(4)} -> HTTP ${String(e.status).padStart(3)} | ${e.servedBy.padEnd(9)} | ${String(e.ms).padStart(4)}ms | ${e.corrId}`
    );
  });

  // 5. Print per-endpoint breakdown
  console.log('\n' + '-'.repeat(92));
  console.log('   📊 PER-ENDPOINT MIXED WORKLOAD BREAKDOWN');
  console.log('-'.repeat(92));
  let totalPassed = 0;
  let totalFailed = 0;
  Object.entries(statsByType)
    .sort((a, b) => b[1].sent - a[1].sent)
    .forEach(([type, s]) => {
      totalPassed += s.passed;
      totalFailed += s.failed;
      const sorted = [...s.latencies].sort((a, b) => a - b);
      const avg = Math.round(sorted.reduce((acc, v) => acc + v, 0) / sorted.length);
      const p95 = percentile(sorted, 95);
      const codes = Object.entries(s.statuses)
        .map(([code, cnt]) => `${code}:${cnt}`)
        .join(', ');
      console.log(
        `   ${type.padEnd(20)} | Sent: ${String(s.sent).padStart(3)} | OK: ${String(s.passed).padStart(3)} | Fail: ${String(s.failed).padStart(2)} | Avg: ${String(avg).padStart(4)}ms | p95: ${String(p95).padStart(4)}ms | [${codes}]`
      );
    });

  // 6. Print load-balancing summary
  const successRate = ((totalPassed / tasks.length) * 100).toFixed(1);
  console.log('\n' + '-'.repeat(92));
  console.log('   ⚖️  NGINX LEAST_CONN DISTRIBUTION ACROSS REPLICAS');
  console.log('-'.repeat(92));
  ['backend-1', 'backend-2', 'backend-3'].forEach((node) => {
    const c = replicaCounts[node] || 0;
    const pct = ((c / tasks.length) * 100).toFixed(1);
    console.log(`   • [${node}] served: ${String(c).padStart(3)} requests (${pct}%)`);
  });
  if (replicaCounts.unknown > 0) {
    console.log(`   • [unknown]   served: ${replicaCounts.unknown} requests`);
  }

  console.log('\n' + '-'.repeat(92));
  console.log('   📈 OVERALL BENCHMARK SUMMARY');
  console.log('-'.repeat(92));
  console.log(`   Total Mixed Requests : ${tasks.length}`);
  console.log(`   Expected Successes   : ${totalPassed} (${successRate}%)`);
  console.log(`   Unexpected Failures  : ${totalFailed}`);
  console.log(`   Elapsed Time         : ${elapsedSec}s`);
  console.log(`   Throughput           : ${rps} req/sec`);
  console.log(`   Cleanup              : Deleted temp product #${tempProductId} from Laravel inventory`);
  console.log('='.repeat(92) + '\n');

  if (totalFailed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('❌ Unhandled benchmark error:', err);
  process.exit(1);
});
