import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from '../src/server/app';

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  const rewrittenPath = parsed.searchParams.get('__path');

  if (rewrittenPath) {
    parsed.searchParams.delete('__path');
    const qs = parsed.searchParams.toString();
    req.url = qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
