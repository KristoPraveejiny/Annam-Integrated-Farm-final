import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import os from 'os';

const DEV_PORT = 5173;

/**
 * The machine's LAN IP, so QR codes generated while developing on localhost
 * still point somewhere a phone can reach. Recomputed on every dev server
 * start, so a new DHCP lease can't leave a stale address baked in. Only the
 * host is injected - the client pairs it with whatever port Vite actually
 * settled on, which is not always DEV_PORT.
 */
function lanHost(): string | null {
  const candidates: string[] = [];

  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family !== 'IPv4' || address.internal) continue;

      // 169.254.x.x is a link-local address Windows assigns to adapters with no
      // DHCP lease - Bluetooth and idle virtual adapters usually have one. It is
      // non-internal, so taking the first match would hand a phone an address it
      // can never reach. Only routable private ranges are worth offering.
      if (address.address.startsWith('169.254.')) continue;

      candidates.push(address.address);
    }
  }

  // A real DHCP-assigned LAN address first; anything else only as a last resort.
  const privateRange = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;
  return candidates.find((address) => privateRange.test(address)) || candidates[0] || null;
}

/**
 * Publish the LAN address as a runtime global on the page.
 *
 * `define` is not a workable channel here: the dev server ships an empty
 * defines map, so the value silently never arrives and QR codes quietly fall
 * back to localhost. Injecting a script tag works identically in dev and build.
 */
function lanHostPlugin() {
  return {
    name: 'inject-lan-host',
    transformIndexHtml: {
      order: 'pre' as const,
      handler(html: string) {
        const host = lanHost();
        if (!host) return html;
        return html.replace(
          '<head>',
          `<head>\n    <script>window.__LAN_HOST__=${JSON.stringify(host)};</script>`
        );
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), lanHostPlugin()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    // Listen on the LAN too, so a phone scanning a QR code can reach the site.
    host: true,
    port: DEV_PORT,
    // Vite blocks requests whose Host header it does not recognise, which would
    // otherwise reject every request arriving through the ngrok tunnel. The tunnel
    // is how a phone reaches the site on a domain PayHere will accept - a LAN IP
    // is rejected by the gateway as an unauthorized payment request.
    allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app', '.ngrok.io'],
    proxy: {
      // Proxy /django-api/* → Django on port 8000
      '/django-api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/django-api/, ''),
      },
      // Proxy /api/* → NodeJS on port 5000
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
      // Proxy /uploads/* → NodeJS on port 5000
      '/uploads': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
});