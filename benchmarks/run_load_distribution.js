/**
 * MILESTONE 5: LOAD DISTRIBUTION BENCHMARK (Node.js Universal Runner)
 * Works in ANY terminal: PowerShell, CMD, Git Bash, Linux, macOS.
 *
 * Usage:
 *   node benchmarks/run_load_distribution.js [totalRequests]
 * Example:
 *   node benchmarks/run_load_distribution.js 500
 */

const http = require('http');

const TOTAL_REQUESTS = parseInt(process.argv[2] || '500', 10);
const API_URL = 'http://localhost:8000/api/v1/products';

console.log('\n' + '='.repeat(85));
console.log('   🚀 MILESTONE 5: REAL PRODUCTS API LOAD DISTRIBUTION BENCHMARK');
console.log('='.repeat(85) + '\n');
console.log(`🎯 Target Endpoint : ${API_URL}`);
console.log(`📊 Total Requests   : ${TOTAL_REQUESTS}`);
console.log(`⚖️  Algorithm        : Least Connections (least_conn via Nginx)`);
console.log(`👥 Available Nodes  : backend-1, backend-2, backend-3 (Port 8000)\n`);

const counts = {
  'backend-1': 0,
  'backend-2': 0,
  'backend-3': 0,
  'unknown': 0
};

let successCount = 0;
let failCount = 0;
let completedCount = 0;
const startTime = Date.now();

function sendRequest(index) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok, servedBy) => {
      if (settled) return;
      settled = true;
      if (ok) {
        successCount++;
        if (counts[servedBy] !== undefined) {
          counts[servedBy]++;
        } else {
          counts[servedBy] = 1;
        }
      } else {
        failCount++;
      }
      onProgress();
      resolve();
    };

    const req = http.get(API_URL, { timeout: 10000 }, (res) => {
      res.on('data', () => {});
      res.on('end', () => {
        done(res.statusCode === 200, res.headers['x-served-by'] || 'unknown');
      });
    });

    req.on('error', () => done(false));
    req.on('timeout', () => {
      req.destroy();
      done(false);
    });
  });
}

function onProgress() {
  completedCount++;
  if (completedCount % 50 === 0 || completedCount === TOTAL_REQUESTS) {
    const pct = Math.round((completedCount / TOTAL_REQUESTS) * 100);
    process.stdout.write(`   Progress: ${completedCount} / ${TOTAL_REQUESTS} requests (${pct}%) completed...\r`);
  }
}

async function run() {
  console.log(`📊 Dispatching ${TOTAL_REQUESTS} requests sequentially through Nginx...`);

  for (let i = 0; i < TOTAL_REQUESTS; i++) {
    await sendRequest(i);
  }

  const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(2);
  const throughput = elapsedSec > 0 ? (TOTAL_REQUESTS / elapsedSec).toFixed(1) : 0;
  const successPct = TOTAL_REQUESTS > 0 ? ((successCount / TOTAL_REQUESTS) * 100).toFixed(1) : 0;

  console.log('\n\n' + '-'.repeat(85));
  console.log('   📈 LOAD DISTRIBUTION SUMMARY');
  console.log('-'.repeat(85));
  console.log(`   Target Endpoint        : ${API_URL}`);
  console.log(`   Total Requests Sent    : ${TOTAL_REQUESTS}`);
  console.log(`   Successful (200 OK)    : ${successCount} (${successPct}% Success Rate)`);
  console.log(`   Failed / Dropped       : ${failCount}`);
  console.log(`   Elapsed Time           : ${elapsedSec} seconds`);
  console.log(`   Throughput             : ${throughput} requests/second\n`);

  console.log('   ⚖️  Traffic Distribution Breakdown Across Replicas:');
  ['backend-1', 'backend-2', 'backend-3'].forEach((node) => {
    const c = counts[node] || 0;
    const pct = successCount > 0 ? ((c / successCount) * 100).toFixed(1) : '0.0';
    if (c > 0) {
      console.log(`      • [${node}] served: ${c} requests (${pct}%) [ACTIVE]`);
    } else {
      console.log(`      • [${node}] served: 0 requests (0%) [OFFLINE / UNUSED]`);
    }
  });

  if (counts.unknown > 0) {
    console.log(`      • [unknown]   served: ${counts.unknown} requests`);
  }

  console.log('\n' + '='.repeat(85));
  console.log('   ✔ TEST COMPLETED SUCCESSFULLY!');
  console.log('='.repeat(85) + '\n');
}

run();
