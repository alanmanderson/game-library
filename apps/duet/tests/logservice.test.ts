import { afterEach, expect, it, vi } from 'vitest';
import { createErrorLogger } from '../server/logservice';

afterEach(() => vi.unstubAllGlobals());

it('reports unexpected errors without leaking room data or error text', async () => {
  const send = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', send);
  const logger = createErrorLogger('http://internal-logs/api/ingest', 'test-logging-key');
  logger.error(new Error('private room state and reconnect token'));
  await logger.close();
  expect(send).toHaveBeenCalledOnce();
  const body = JSON.parse(send.mock.calls[0][1].body);
  expect(body.entries).toHaveLength(1);
  expect(body.entries[0]).toMatchObject({ service: 'duet', level: 'error', error_type: 'Error' });
  expect(JSON.stringify(body)).not.toContain('private room state');
  expect(JSON.stringify(body)).not.toContain('test-logging-key');
});

it('does not interrupt gameplay when internal logging is unavailable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  const logger = createErrorLogger('http://internal-logs/api/ingest');
  logger.error(new Error('database failure'));
  await expect(logger.close()).resolves.toBeUndefined();
});
