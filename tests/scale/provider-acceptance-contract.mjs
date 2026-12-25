import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationName = '20261224020000_provider_acceptance_concurrency_and_worker_offers.sql';
const migrationPath = path.join(root, 'supabase', 'migrations', migrationName);
const sql = fs.readFileSync(migrationPath, 'utf8');
const fn = (name) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}`);
  assert.notEqual(start, -1, `missing function ${name}`);
  const end = sql.indexOf('$function$;', start);
  assert.notEqual(end, -1, `unterminated function ${name}`);
  return sql.slice(start, end + '$function$;'.length);
};
const hasRequestLock = (body) => body.includes('hashtextextended(_request_id::text, 91840061)') || body.includes('hashtextextended(r.id::text, 91840061)');
const hasRoleLock = (body, role, userExpr = 'auth.uid()') => body.includes(`hashtextextended(${userExpr}::text || ':${role}', 0)`);

assert.equal((sql.match(/pg_advisory_xact_lock\(9184006[01]\)/g) ?? []).length, 0, 'global advisory locks must be removed');
assert.equal((sql.match(/SECURITY DEFINER/g) ?? []).length, (sql.match(/SET search_path = ''/g) ?? []).length, 'every SECURITY DEFINER function must pin an empty search_path');
assert.equal((sql.match(/`r`n/g) ?? []).length, 0, 'no literal PowerShell newline markers');
assert.equal((sql.match(/�|ط§ظ|ظ…ظ|طھط/g) ?? []).length, 0, 'SQL text must not contain corrupted Arabic');

const serviceAccept = fn('accept_service_request');
assert.ok(serviceAccept.includes('service_request_providers'), 'team acceptance must be preserved');
assert.ok(serviceAccept.includes('ws.service_id = r.service_id'), 'worker specialty must match the exact service');
assert.ok(serviceAccept.includes('r.level_required IS NULL OR wp.level = r.level_required'), 'worker level must match');
assert.ok(serviceAccept.includes("WHEN r.type::text = 'service' THEN 'worker'"), 'service requests must map to the worker role');
assert.ok(serviceAccept.includes("WHEN r.type::text = 'taxi' AND r.vehicle_category = 'large'::public.vehicle_category THEN 'large_driver'"), 'large taxi requests must map to the large-driver role');
assert.ok(serviceAccept.includes("WHEN r.type::text = 'taxi' THEN 'driver'"), 'regular taxi requests must map to the driver role');
assert.ok(serviceAccept.includes("auth.uid()::text || ':' || v_role"), 'provider lock must be scoped to the selected role');
assert.ok(serviceAccept.includes("r.pricing_mode::text = 'negotiable'") && serviceAccept.includes('service_requires_offer'), 'negotiable worker requests must go through customer-approved offers');
assert.ok(serviceAccept.includes('public.driver_profiles') && serviceAccept.includes('public.naqil_profiles') && serviceAccept.includes('public.worker_profiles'), 'all three provider profile tables must remain isolated');
assert.ok(hasRequestLock(serviceAccept), 'service acceptance must lock the request');
assert.ok(serviceAccept.includes('FOR UPDATE;'), 'provider profile must be locked during acceptance');

const largeAccept = fn('accept_large_vehicle_request');
assert.ok(largeAccept.includes('public.naqil_profiles'), 'large-driver acceptance must use naqil_profiles');
assert.ok(!largeAccept.includes('public.driver_profiles'), 'large-driver acceptance must not read taxi profiles');
assert.ok(largeAccept.includes("provider_role = 'large_driver'"), 'large-driver role must be persisted');
assert.ok(hasRoleLock(largeAccept, 'large_driver'), 'large-driver lock must be role-scoped');
assert.ok(hasRequestLock(largeAccept), 'large-driver acceptance must lock the request');
assert.ok(largeAccept.indexOf("':large_driver', 0)") < largeAccept.indexOf('provider_has_active_request'), 'active-request check must run after the provider lock');

const largeSubmit = fn('submit_large_vehicle_offer');
assert.ok(largeSubmit.includes('public.naqil_profiles'), 'large-driver offer submission must use naqil_profiles');
assert.ok(largeSubmit.includes('_price < 15000') && largeSubmit.includes('_price > 500000') && largeSubmit.includes('_price % 5000 <> 0'), 'large-driver bids must be 15,000–500,000 IQD in 5,000 IQD steps');
assert.ok(hasRoleLock(largeSubmit, 'large_driver'), 'large-driver offer submission must use a role lock');
assert.ok(hasRequestLock(largeSubmit), 'large-driver offer submission must use a request lock');

const workerSubmit = fn('submit_worker_service_offer');
assert.ok(workerSubmit.includes('_price < 15000') && workerSubmit.includes('_price > 500000') && workerSubmit.includes('_price % 5000 <> 0'), 'worker bids must be 15,000–500,000 IQD in 5,000 IQD steps');
assert.ok(hasRoleLock(workerSubmit, 'worker'), 'worker offer submission must use a role lock');
assert.ok(hasRequestLock(workerSubmit), 'worker offer submission must use a request lock');
assert.ok(workerSubmit.includes("provider_role='worker'"), 'worker active-request guard must be role-scoped');
if (['naql-mamnoon', 'usta-mamnoon'].includes(path.basename(root))) {
  const driverPopupPath = path.join(root, 'src', 'components', 'driver-offer-popup.tsx');
  if (fs.existsSync(driverPopupPath)) {
    const driverPopup = fs.readFileSync(driverPopupPath, 'utf8');
    assert.ok(driverPopup.includes('roundPriceToNext5000'), 'large-driver web offer must round to 5,000 IQD steps');
    assert.ok(driverPopup.includes('500000'), 'large-driver web offer must support the 500,000 IQD ceiling');
    assert.ok(!driverPopup.includes('roundPriceToNearest250'), 'legacy 250 IQD bid increments must be removed');
  }
  const providerHomePath = path.join(root, 'src', 'routes', 'home.tsx');
  if (fs.existsSync(providerHomePath)) {
    const providerHome = fs.readFileSync(providerHomePath, 'utf8');
    assert.ok(providerHome.includes('getMinimumOfferPrice'), 'provider home must show the request budget floor');
    assert.ok(providerHome.includes('price % 5000 !== 0'), 'provider home must enforce 5,000 IQD bid steps');
    if (path.basename(root) === 'usta-mamnoon') {
      assert.ok(providerHome.includes('submit_worker_service_offer'), 'Usta web home must submit worker service bids');
      assert.ok(providerHome.includes('workerOfferPrices'), 'Usta web home must expose a worker bid input');
    }
  }
}

const largeOfferAccept = fn('accept_large_vehicle_offer');
assert.ok(largeOfferAccept.includes('public.naqil_profiles'), 'customer acceptance of a large-vehicle offer must use naqil_profiles');
assert.ok(!largeOfferAccept.includes('public.driver_profiles'), 'large offer acceptance must not read taxi profiles');
assert.ok(hasRoleLock(largeOfferAccept, 'large_driver', 'o.provider_id'), 'large offer acceptance must lock the selected provider role');
assert.ok(hasRequestLock(largeOfferAccept), 'large offer acceptance must lock the request');
assert.ok(largeOfferAccept.includes("provider_role = 'large_driver'"), 'large offer acceptance must verify role isolation');

const workerOfferAccept = fn('accept_worker_service_offer');
assert.ok(workerOfferAccept.includes('public.worker_profiles'), 'worker offer acceptance must validate the worker profile');
assert.ok(workerOfferAccept.includes('ws.service_id = r.service_id'), 'worker offer acceptance must validate exact specialty');
assert.ok(workerOfferAccept.includes('service_request_providers'), 'worker offer acceptance must create the team assignment');
assert.ok(hasRoleLock(workerOfferAccept, 'worker', 'o.provider_id'), 'worker offer acceptance must lock the selected provider role');
assert.ok(hasRequestLock(workerOfferAccept), 'worker offer acceptance must lock the request');
assert.ok(workerOfferAccept.includes("provider_role = 'worker'"), 'worker offer acceptance must bind the worker role');

const workerReject = fn('reject_worker_service_offer');
assert.ok(workerReject.includes('r.customer_id <> auth.uid()'), 'only the request customer can reject a worker offer');
assert.ok(workerReject.includes("o.status <> 'pending'"), 'only pending worker offers can be rejected');
assert.ok(workerReject.includes("r.pricing_mode::text <> 'negotiable'"), 'only negotiable service requests can reject worker offers');

const webRequestPath = path.join(root, 'src', 'routes', 'request.$id.tsx');
if (path.basename(root) === 'mamnoon' && fs.existsSync(webRequestPath)) {
  const webRequest = fs.readFileSync(webRequestPath, 'utf8');
  assert.ok(webRequest.includes('serviceOffers'), 'customer web request must load worker service offers');
  assert.ok(webRequest.includes('accept_worker_service_offer'), 'customer web request must accept worker offers');
  assert.ok(webRequest.includes('reject_worker_service_offer'), 'customer web request must reject worker offers');
}
const nativeRequestPath = path.join(root, 'expo-app', 'app', 'request', '[id].tsx');
if (fs.existsSync(nativeRequestPath)) {
  const nativeRequest = fs.readFileSync(nativeRequestPath, 'utf8');
  if (nativeRequest.includes('serviceOffers')) {
    assert.ok(nativeRequest.includes('accept_worker_service_offer'), 'customer native request must accept worker offers');
    assert.ok(nativeRequest.includes('reject_worker_service_offer'), 'customer native request must reject worker offers');
  }
}

const serviceDispatch = fn('process_service_dispatch');
const taxiDispatch = fn('process_taxi_dispatch');
assert.ok(serviceDispatch.includes('FOR UPDATE OF q SKIP LOCKED'), 'service dispatch must claim queue rows independently');
assert.ok(taxiDispatch.includes('FOR UPDATE OF q SKIP LOCKED'), 'taxi dispatch must claim queue rows independently');

const migrationHash = crypto.createHash('sha256').update(sql).digest('hex');
assert.equal(migrationHash, '067c5fd57c240d1c2157c965cea72c40e2eb52a86e5cba039ae63145fe9b5fa6', 'provider concurrency migration must match the reviewed shared SQL contract');

console.log('PASS provider acceptance concurrency contract');
console.log('PASS exact worker specialty and level matching');
console.log('PASS Naql profile isolation and worker offer acceptance/rejection');
console.log('PASS role-scoped request locks and parallel dispatch queue claims');
console.log('PASS four-repository migration parity');


// Taxi customer no-show is provider-authenticated, arrival-gated, contact-confirmed,
// server-timed, and excluded from provider cancellation penalties.
const taxiNoShowMigrationPath = path.join(root, 'supabase', 'migrations', '20261225090000_taxi_customer_no_show.sql');
const taxiNoShowMigration = fs.readFileSync(taxiNoShowMigrationPath, 'utf8');
const taxiNoShowFunctionStart = taxiNoShowMigration.indexOf('CREATE OR REPLACE FUNCTION public.report_taxi_customer_no_show');
const taxiNoShowFunctionEnd = taxiNoShowMigration.indexOf('$function$;', taxiNoShowFunctionStart);
assert.ok(taxiNoShowFunctionStart >= 0 && taxiNoShowFunctionEnd > taxiNoShowFunctionStart, 'taxi no-show RPC must be defined');
const taxiNoShowFunction = taxiNoShowMigration.slice(taxiNoShowFunctionStart, taxiNoShowFunctionEnd);
assert.ok(taxiNoShowFunction.includes('r.provider_id IS DISTINCT FROM auth.uid()'), 'only the assigned captain may report a no-show');
assert.ok(taxiNoShowFunction.includes("public.has_role(auth.uid(), 'driver')"), 'no-show must be restricted to taxi-driver role');
assert.ok(taxiNoShowFunction.includes("r.type::text <> 'taxi'"), 'no-show must be restricted to taxi requests');
assert.ok(taxiNoShowFunction.includes("r.status <> 'accepted'"), 'no-show must not cancel a started or terminal request');
assert.ok(taxiNoShowFunction.includes('r.provider_arrived_at IS NULL'), 'captain arrival must be persisted before no-show');
assert.ok(taxiNoShowFunction.includes("interval '5 minutes'"), 'server must enforce the five-minute waiting period');
assert.ok(taxiNoShowFunction.includes('COALESCE(_contact_attempted, false)'), 'captain must attest that they attempted to contact the customer');
assert.ok(taxiNoShowMigration.includes("NEW.cancellation_reason IS DISTINCT FROM 'customer_no_show'"), 'customer no-show must not incur provider cancellation penalties');
assert.ok(taxiNoShowMigration.includes('GRANT EXECUTE ON FUNCTION public.report_taxi_customer_no_show(uuid, boolean) TO authenticated'), 'no-show RPC must be available to authenticated users only');
console.log('PASS taxi customer no-show wait, authorization, contact, and penalty-exemption contract');

const noShowCaptainScreen = fs.readFileSync(path.join(root, 'expo-app', 'app', 'request', '[id].tsx'), 'utf8');
assert.ok(noShowCaptainScreen.includes('rpc("report_taxi_customer_no_show"'), 'captain screen must call the dedicated no-show RPC');
assert.ok(noShowCaptainScreen.includes('taxiNoShowWaitRemainingSeconds'), 'captain screen must show the server-aligned five-minute wait countdown');
assert.ok(noShowCaptainScreen.includes('هل انتظرت خمس دقائق بعد تأكيد وصولك وحاولت الاتصال بالزبون؟'), 'captain must confirm waiting and attempting contact before no-show');
assert.ok(taxiNoShowMigration.includes('mamnoon.allow_provider_taxi_no_show'), 'taxi acceptance guard must allow only the validated provider no-show path');
assert.ok(taxiNoShowMigration.includes("NEW.cancellation_reason = 'customer_no_show'"), 'cancellation guard must bind the bypass to the no-show reason');
assert.ok(taxiNoShowFunction.includes('public.payment_transactions'), 'no-show must serialize against ZainCash settlement');
assert.ok(taxiNoShowFunction.includes('ORDER BY id') && taxiNoShowFunction.includes('FOR UPDATE'), 'no-show must lock pending/paid payment rows before locking the request');
console.log('PASS captain no-show countdown and confirmation UI');
