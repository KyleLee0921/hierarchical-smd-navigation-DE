import { createServer } from 'vite';
import type { FullConfig } from '@playwright/test';

// Keep a dedicated server in the runner process. This also avoids leaving a
// child npm/cmd process listening after tests finish on Windows.
export default async function startServer(config: FullConfig) {
  const url = new URL(config.projects[0].use.baseURL!);
  const server = await createServer({
    server: { host: url.hostname, port: Number(url.port), strictPort: true, hmr: false },
  });
  await server.listen();
  return async () => { await server.close(); };
}
