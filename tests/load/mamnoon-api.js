import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const apiErrors = new Rate('mamnoon_api_errors');
const requestLatency = new Trend('mamnoon_request_latency', true);

const targetEnv = __ENV.TARGET_ENV || '';
const baseUrl = (__ENV.TARGET_URL || '').replace(/\/$/, '');
const targetPath = __ENV.TARGET_PATH || '';
const peakVus = Number(__ENV.VUS_PEAK || 50);
const duration = __ENV.HOLD_DURATION || '3m';
const productionProjectRef = 'enteiolvirenbhkyskgb';

if (targetEnv !== 'staging') {
  throw new Error('Safety stop: set TARGET_ENV=staging. Production load tests are not permitted by this script.');
}
if (!baseUrl || !targetPath.startsWith('/')) {
  throw new Error('Set TARGET_URL and an absolute TARGET_PATH, for example /health.');
}
if (!Number.isInteger(peakVus) || peakVus < 1 || peakVus > 500) {
  throw new Error('VUS_PEAK must be an integer between 1 and 500 for this initial controlled test.');
}
if (baseUrl.includes(productionProjectRef) || baseUrl.includes('enteiolvirenbhkyskgb.supabase.co')) {
  throw new Error('Safety stop: the configured URL points to Mamnoon production.');
}

export const options = {
  scenarios: {
    staged_api_baseline: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: Math.min(10, peakVus) },
        { duration: '2m', target: Math.min(25, peakVus) },
        { duration, target: peakVus },
        { duration: '1m', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    mamnoon_api_errors: ['rate<0.01'],
    mamnoon_request_latency: ['p(95)<500'],
  },
};

export default function () {
  const headers = { Accept: 'application/json' };
  if (__ENV.AUTH_TOKEN) headers.Authorization = `Bearer ${__ENV.AUTH_TOKEN}`;

  const response = http.get(`${baseUrl}${targetPath}`, {
    headers,
    tags: { service: __ENV.SERVICE_NAME || 'mamnoon-api', environment: 'staging' },
    timeout: '10s',
  });

  const ok = check(response, {
    'endpoint returns 2xx': (r) => r.status >= 200 && r.status < 300,
    'response is not empty': (r) => Boolean(r.body && r.body.length > 0),
  });

  apiErrors.add(!ok);
  requestLatency.add(response.timings.duration);
  sleep(1);
}
