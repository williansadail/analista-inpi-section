import { readFile } from 'node:fs/promises';

import { InpiHttpClient } from '../inpi/http/inpi-http.client.js';

// Replay historical, sanitized HTML through the real HTTP client and parsers.
// No fetch, credential, or remote request is used by this mode.
export const createOfflineFixtureClientFactory = async () => {
  const fixture = (name: string) => readFile(new URL(`../../tests/fixtures/inpi/${name}`, import.meta.url), 'utf8');
  const [exact, page1, page2, detail] = await Promise.all([
    fixture('trademark-search-exact-results.html'),
    fixture('pagination/section-radical-page-1.html'),
    fixture('pagination/section-radical-page-2.html'),
    fixture('process-detail-section-816271577.html'),
  ]);
  const response = (html: string, cookie = false) => new Response(Buffer.from(html, 'latin1'), {
    headers: {
      'Content-Type': 'text/html;charset=ISO-8859-1',
      ...(cookie ? { 'Set-Cookie': 'JSESSIONID=offline-fixture; Path=/pePI; HttpOnly; Secure' } : {}),
    },
  });
  let clientCount = 0;
  return () => {
    const planClient = clientCount++ === 0;
    const queue = [
      response('<html><body>pePI offline</body></html>', true),
      ...Array.from({ length: 3 }, () => response('<html><body>offline</body></html>')),
      response(exact),
      ...(planClient ? [response(page1), response(page2)] : [response(detail)]),
    ];
    return new InpiHttpClient({ transport: async () => {
      const next = queue.shift();
      if (!next) throw new Error('Reprodução offline recebeu uma operação não prevista.');
      return next;
    } });
  };
};
