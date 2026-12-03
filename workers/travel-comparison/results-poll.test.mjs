import test from 'node:test';
import assert from 'node:assert/strict';
import { collectResults, searchBody } from './worker.mjs';

const env = { KTEMIA_API_KEY: 'test-key' };
const noWait = () => Promise.resolve();

function stubFetch(sequence) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const step = sequence.shift() ?? { status: 202, body: {} };
    return new Response(JSON.stringify(step.body), { status: step.status, headers: { 'Content-Type': 'application/json' } });
  };
  return calls;
}

test('polls while the supplier is still collecting offers', async () => {
  const calls = stubFetch([
    { status: 202, body: { pending: true } },
    { status: 200, body: { flights: [], pending: true } },
    { status: 200, body: { flights: [{ id: 'f1', legs: [] }], searchToken: 't' } }
  ]);
  const data = await collectResults(env, 'flights', 'tok', { wait: noWait });
  assert.equal(data.flights.length, 1);
  assert.equal(calls.length, 3);
});

test('treats 404 NO_RESULTS as an empty result set, not an error', async () => {
  stubFetch([{ status: 404, body: { error: 'NO_RESULTS' } }]);
  const data = await collectResults(env, 'flights', 'tok', { wait: noWait });
  assert.equal(data.noResults, true);
});

test('gives up gracefully with pending:true instead of throwing', async () => {
  stubFetch(Array.from({ length: 8 }, () => ({ status: 202, body: {} })));
  const data = await collectResults(env, 'hotels', 'tok', { wait: noWait, tries: 8 });
  assert.equal(data.pending, true);
});

test('PKR falls back to the documented US market instead of inventing a PKR quote', () => {
  const { country } = searchBody({ type: 'flights', from: 'KHI', to: 'DXB', dep: '2027-03-01', pax: 1, cabin: 'economy', currency: 'PKR' });
  assert.equal(country, 'US');
});

test('rejects a country that Ktemia does not publish', () => {
  assert.throws(() => searchBody({ type: 'flights', from: 'KHI', to: 'DXB', dep: '2027-03-01', pax: 1, cabin: 'economy', currency: 'XYZ' }), /Supplier request unavailable/);
});

test('builds the documented Ktemia flight body', () => {
  const { body, country } = searchBody({ type: 'flights', from: 'KHI', to: 'DXB', dep: '2027-03-01', ret: '2027-03-08', pax: 2, cabin: 'premium', currency: 'AED' });
  assert.equal(country, 'AE');
  assert.deepEqual(body.passengers, { adults: 2, children: 0, infantsOnLap: 0 });
  assert.equal(body.cabin, 'premiumEconomy');
  assert.equal(body.returnDate, '2027-03-08');
  assert.equal('currency' in body, false);
});
