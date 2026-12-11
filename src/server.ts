import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';

import { leadEndpoint } from './server/lead-endpoint';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

/**
 * Forms: the browser posts to /api/lead; the checked lead is forwarded to the
 * automation webhook (n8n). The webhook address lives only on the server.
 */
const leadWebhookUrl = process.env['LEAD_WEBHOOK_URL'];
if (leadWebhookUrl) {
  app.use(
    '/api/lead',
    leadEndpoint({
      site: 'sviy-maister.com',
      webhookUrl: leadWebhookUrl,
      // The n8n workflow was built for the old browser request, which sent JSON as text/plain.
      forwardContentType: 'text/plain;charset=utf-8',
    }),
  );
} else {
  console.warn('LEAD_WEBHOOK_URL is not set: /api/lead is disabled, forms will not be delivered.');
}

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
