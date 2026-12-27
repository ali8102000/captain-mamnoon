import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationPath = path.join(root, 'supabase/migrations/20261225020000_baly_taxi_no_show_requeue.sql');
const screenPath = path.join(root, 'expo-app/app/request/[id].tsx');
const sql = fs.readFileSync(migrationPath, 'utf8');
const screen = fs.readFileSync(screenPath, 'utf8');

assert.ok(sql.includes('provider_report_taxi_customer_no_show'), 'dedicated no-show RPC must exist');
assert.ok(sql.includes("v_request.provider_arrived_at > now() - interval '5 minutes'"), 'server must enforce the five-minute wait');
assert.ok(sql.includes('_contact_attempted IS DISTINCT FROM true'), 'server must require a confirmed contact attempt');
assert.ok(sql.includes("v_request.status::text <> 'accepted'"), 'only accepted requests may be released');
assert.ok(sql.includes("v_request.type::text <> 'taxi'"), 'no-show RPC must be limited to taxi requests');
assert.ok(sql.includes('provider_no_show_reports'), 'no-show attempts must be auditable');
assert.ok(sql.includes("SET status = 'searching'") && sql.includes('provider_id = NULL'), 'request must return to dispatch');
assert.ok(sql.includes('cancelled_by = NULL'), 'customer no-show must not trigger provider cancellation penalties');
assert.ok(sql.includes('public.has_admin_access(auth.uid())'), 'no-show report reads must remain admin-scoped');
assert.ok(screen.includes('provider_report_taxi_customer_no_show'), 'provider screen must call the dedicated no-show RPC');
assert.ok(screen.includes('noShowRemainingSeconds'), 'provider screen must show the waiting countdown');
assert.ok(screen.includes('الزبون لم يحضر'), 'provider screen must expose the no-show action');
assert.ok(screen.includes('wait_period_not_elapsed'), 'provider screen must handle premature reports safely');

console.log('PASS Baly taxi no-show parity contract');
