import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FixtureServer {
  url: string;
  close: () => Promise<void>;
  /** Bodies received by /one-click, so tests can assert on the RFC 8058 payload. */
  oneClickBodies: string[];
  oneClickHeaders: http.IncomingHttpHeaders[];
}

const page = (body: string) => `<html><body>${body}</body></html>`;

export async function startFixtureServer(): Promise<FixtureServer> {
  const oneClickBodies: string[] = [];
  const oneClickHeaders: http.IncomingHttpHeaders[] = [];

  const server = http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    const send = (code: number, body: string, type = 'text/html') => {
      res.writeHead(code, { 'content-type': type });
      res.end(body);
    };

    if (path === '/one-click') {
      if (req.method !== 'POST') return send(405, 'method not allowed');
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        oneClickBodies.push(raw);
        oneClickHeaders.push(req.headers);
        send(200, 'ok', 'text/plain');
      });
      return;
    }

    // Everything past /one-click is a GET-only endpoint.
    if (req.method !== 'GET') return send(405, 'method not allowed');

    switch (path) {
      case '/success-get':
        return send(200, page('<h1>You have been unsubscribed.</h1>'));
      case '/german-success':
        return send(200, page('<h1>Sie wurden abgemeldet.</h1>'));
      case '/confirm-page':
        return send(
          200,
          page('<form method="get" action="/success-get"><button type="submit">Confirm unsubscribe</button></form>'),
        );
      case '/german-confirm':
        return send(
          200,
          page('<form method="get" action="/german-success"><button type="submit">Jetzt abmelden</button></form>'),
        );
      case '/destructive':
        // A generic confirm button sitting next to a destructive control: the browser
        // step must refuse rather than guess.
        return send(
          200,
          page(
            '<h1>Account settings</h1><button>Delete account</button>' +
              '<form method="get" action="/success-get"><button type="submit">Confirm</button></form>',
          ),
        );
      case '/no-controls':
        return send(200, page('<p>Nothing to see here.</p>'));
      case '/empty':
        return send(200, '');
      case '/dead':
        return send(500, 'boom');
      case '/newsletter-body':
        return send(
          200,
          page('<a href="/confirm-page">Unsubscribe</a>'),
        );
      default:
        return send(404, 'not found');
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    oneClickBodies,
    oneClickHeaders,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
