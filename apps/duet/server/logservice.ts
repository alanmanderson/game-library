interface LogEntry {
  service: 'duet';
  source: 'backend';
  level: 'error';
  message: string;
  error_type: string;
  timestamp: string;
}

export function createErrorLogger(
  endpoint = process.env.LOG_SERVICE_URL,
  apiKey = process.env.LOG_SERVICE_API_KEY,
) {
  let buffer: LogEntry[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!endpoint || !buffer.length) return;
    const entries = buffer;
    buffer = [];
    try {
      await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({ entries }),
        signal: AbortSignal.timeout(3_000),
      });
    } catch {
      // Monitoring outages must not interrupt a room or retain private state.
    }
  }

  return {
    error(error: unknown) {
      if (!endpoint) return;
      buffer.push({
        service: 'duet',
        source: 'backend',
        level: 'error',
        message: 'Unexpected room server error',
        error_type: error instanceof Error ? error.name : 'UnknownError',
        timestamp: new Date().toISOString(),
      });
      if (buffer.length >= 20) void flush();
      else if (!timer) {
        timer = setTimeout(() => void flush(), 5_000);
        timer.unref();
      }
    },
    close: flush,
  };
}
