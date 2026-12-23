import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const firebase = JSON.parse(readFileSync(new URL('../google-services.json', import.meta.url), 'utf8'));
const packageName = app.expo?.android?.package;

assert.ok(packageName, 'Android package must be configured');
assert.equal(app.expo.android.googleServicesFile, './google-services.json');
assert.equal(firebase.project_info?.project_id, 'mamnoon-bbc0f');
const client = (firebase.client ?? []).find((item) => item.client_info?.android_client_info?.package_name === packageName);
assert.ok(client, `Firebase config must contain Android client ${packageName}`);
assert.ok(client.client_info?.mobilesdk_app_id, 'Firebase Android app ID must exist');
assert.ok(Array.isArray(client.api_key) && client.api_key.length > 0, 'Firebase API key must exist');
assert.equal(Object.hasOwn(firebase, 'private_key'), false, 'Public config must not contain service-account private keys');

console.log(`PASS FCM config: ${packageName} -> ${firebase.project_info.project_id}`);
