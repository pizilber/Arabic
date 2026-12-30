// What the app understands of the answers of Google and Claude.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './setup.mjs';
import { otherStart } from '../../docs/js/ai/check.js';
import { readClaudeError, strict } from '../../docs/js/ai/claude.js';
import { nextReset, readGoogleError } from '../../docs/js/ai/google.js';

const near = (a, b, by) => assert.ok(Math.abs(a - b) < by, `${a}, not ${b}`);

test('Google errors are told apart', () => {
  const error = (code, message, more = {}) => readGoogleError(code, { error: { code, message, ...more } });
  const day = error(
    429,
    'Rate limit exceeded for model x (limit: 100 requests per day on Tier 1). Please retry in 1h28m19s or upgrade.',
  );
  assert.equal(day.kind, 'day');
  assert.equal(day.limit, 100);
  near(day.until - Date.now(), 5299000, 5000);
  assert.equal(error(429, 'Quota exceeded for metric: free_tier_input_token_count, limit: 250000 per day').limit, 0);
  const details = [{ '@type': 'x.RetryInfo', retryDelay: '34s' }];
  const minute = error(429, 'Quota exceeded', { status: 'RESOURCE_EXHAUSTED', details });
  assert.equal(minute.kind, 'minute');
  near(minute.until - Date.now(), 35500, 2000);
  assert.equal(error(429, 'Quota exceeded for metric: free_tier_requests, limit: 0').kind, 'nofree');
  assert.equal(error(400, 'API key not valid. Please pass a valid API key.').kind, 'key');
  assert.equal(error(404, 'voice not found').kind, 'missing');
  assert.equal(error(503, 'overloaded').kind, 'busy');
  assert.equal(error(402, 'x').kind, 'credit');
  assert.equal(error(400, 'bad field').kind, 'bad');
});

test('the daily quota starts again at midnight in California, and the app waits a minute more', () => {
  const noon = Date.UTC(2026, 11, 23, 20);
  assert.equal(new Date(nextReset(noon)).toISOString().slice(0, 16), '2026-12-24T08:01');
});

test("a verb that begins like someone else's is noticed in a recording", () => {
  const other = ['بتوفر تتوفر', 'بتتوفر تتوفر', 'بتعرف بيعرف', 'بيقول بتقول', 'بشرب تشرب'];
  for (const pair of other) assert.ok(otherStart(...pair.split(' ')), pair);
  // spelling only, or another word altogether, which is the business of the word check
  const same = ['منشوف بنشوف', 'بيشرب بشرب', 'بشوفها بيشوفها', 'بنت بيت', 'قهوة اهوة', 'مش من', 'الوقت الوقت'];
  for (const pair of same) assert.ok(!otherStart(...pair.split(' ')), pair);
});

test('requests to Claude keep to its schema rules', () => {
  const item = { type: 'object', properties: { a: { type: 'integer', enum: [0, 1] } }, required: ['a'] };
  const { additionalProperties, properties } = strict({
    type: 'object',
    properties: { list: { type: 'array', minItems: 1, maxItems: 5, items: item } },
    required: ['list'],
  });
  assert.equal(additionalProperties, false);
  assert.ok(!('maxItems' in properties.list) && !('minItems' in properties.list));
  assert.equal(properties.list.items.additionalProperties, false);
  assert.deepEqual(properties.list.items.properties.a.enum, [0, 1]);
});

test('Claude errors are told apart', () => {
  const CREDIT = 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade.';
  const CORS = 'CORS requests are not allowed for this Organization because of its settings';
  const overLimit = { error_code: 'enforced_spend_limit_reached' };
  const cases = [
    ['key', 401, 'authentication_error', 'invalid x-api-key'],
    ['blocked', 401, 'authentication_error', CORS],
    ['credit', 400, 'invalid_request_error', CREDIT],
    ['credit', 402, 'billing_error', 'x'],
    ['credit', 429, 'rate_limit_error', 'You have reached your API usage limits: x', overLimit],
    ['minute', 429, 'rate_limit_error', 'x'],
    ['missing', 404, 'not_found_error', 'model: x'],
    ['blocked', 403, 'permission_error', 'x'],
    ['busy', 529, 'overloaded_error', 'Overloaded'],
    ['bad', 400, 'invalid_request_error', 'output_config: x'],
  ];
  for (const [kind, status, type, message, details] of cases) {
    assert.equal(readClaudeError(status, { type: 'error', error: { type, message, details } }).kind, kind, message);
  }
  assert.equal(readClaudeError(500, null).kind, 'busy');
});
