import express from 'express';

/**
 * POST /api/lead — server side of every form on the site.
 *
 * The browser never talks to the automation webhook directly: it posts here,
 * this endpoint checks the request and forwards a cleaned copy.
 * Standard: /root/projects/SECURITY.md (section «Сайт і API»).
 *
 * Protections: JSON only, 20 KB body limit, same-site Origin check, bot traps
 * (hidden `hp` field must stay empty, `t` = ms on page must be plausible),
 * per-IP and global rate limits, every string trimmed / stripped of control
 * characters / capped, bounded arrays and nesting.
 *
 * Every decision is logged as one JSON line (`"tag":"form"`) without personal
 * data, so a person or an AI agent can read the container log and see what
 * happened: `docker logs <container> | grep '"tag":"form"'`.
 */
export interface LeadEndpointOptions {
  /** Short site name for the log lines. */
  site: string;
  /** Where accepted leads are forwarded (n8n webhook). */
  webhookUrl: string;
  /** Content-Type the webhook workflow expects. */
  forwardContentType?: string;
}

const MAX_BODY = '20kb';
const MAX_STRING = 2000;
const MAX_ARRAY = 30;
const MAX_KEYS = 40;
const MAX_DEPTH = 3;
const MIN_MS_ON_PAGE = 1500;
const PER_IP_PER_HOUR = 6;
const GLOBAL_PER_DAY = 300;

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

function clean(value: unknown, depth = 0): Json | undefined {
  if (typeof value === 'string') {
    // eslint-disable-next-line no-control-regex
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, MAX_STRING);
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'boolean' || value === null) return value;
  if (depth >= MAX_DEPTH) return undefined;
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY).map((item) => clean(item, depth + 1)).filter((item) => item !== undefined) as Json[];
  }
  if (typeof value === 'object') {
    const out: { [key: string]: Json } = {};
    for (const [key, item] of Object.entries(value as object).slice(0, MAX_KEYS)) {
      if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) continue;
      const cleaned = clean(item, depth + 1);
      if (cleaned !== undefined) out[key] = cleaned;
    }
    return out;
  }
  return undefined;
}

export function leadEndpoint(options: LeadEndpointOptions): express.Router {
  const router = express.Router();
  const hitsByIp = new Map<string, number[]>();
  let dayStart = Date.now();
  let dayCount = 0;

  const log = (event: 'accepted' | 'rejected' | 'failed', details: Record<string, unknown>) =>
    console.log(JSON.stringify({ tag: 'form', site: options.site, time: new Date().toISOString(), event, ...details }));

  router.post('/', express.json({ limit: MAX_BODY, type: 'application/json' }), async (req, res) => {
    const ip = String(req.headers['x-real-ip'] || req.ip || 'unknown');
    const reject = (status: number, reason: string) => {
      log('rejected', { reason, ip, status });
      res.status(status).json({ ok: false, error: reason });
    };

    if (!req.is('application/json')) return reject(415, 'not_json');

    // Browsers always send Origin on cross-site POSTs: accept only our own site.
    const origin = req.headers.origin;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    try {
      if (origin && new URL(origin).host !== host) return reject(403, 'foreign_origin');
    } catch {
      return reject(403, 'bad_origin');
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reject(400, 'bad_body');

    // Bot traps. Answer 200 so a bot does not learn it was filtered.
    const tooFast = typeof body['t'] !== 'number' || body['t'] < MIN_MS_ON_PAGE;
    if ((typeof body['hp'] === 'string' && body['hp'] !== '') || tooFast) {
      log('rejected', { reason: body['hp'] ? 'honeypot_filled' : 'submitted_too_fast', ip, status: 200 });
      res.json({ ok: true });
      return;
    }

    const now = Date.now();
    if (now - dayStart > 86_400_000) { dayStart = now; dayCount = 0; }
    const recent = (hitsByIp.get(ip) ?? []).filter((time) => now - time < 3_600_000);
    if (recent.length >= PER_IP_PER_HOUR) return reject(429, 'rate_limit_ip');
    if (dayCount >= GLOBAL_PER_DAY) return reject(429, 'rate_limit_global');
    recent.push(now);
    hitsByIp.set(ip, recent);
    dayCount += 1;
    if (hitsByIp.size > 5000) hitsByIp.clear();

    const { hp: _hp, t: _t, ...rest } = body;
    const lead = clean(rest) as { [key: string]: Json };
    const hasContact = ['phone', 'email', 'clientPhone'].some((key) => typeof lead[key] === 'string' && (lead[key] as string).length >= 3);
    if (!hasContact) return reject(400, 'no_contact');

    try {
      const forwarded = await fetch(options.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': options.forwardContentType ?? 'application/json' },
        body: JSON.stringify(lead),
        signal: AbortSignal.timeout(15_000),
      });
      if (!forwarded.ok) throw new Error(`webhook status ${forwarded.status}`);
      log('accepted', { ip, type: lead['type'] ?? lead['service'] ?? null, fields: Object.keys(lead).length });
      res.json({ ok: true });
    } catch (error) {
      log('failed', { reason: 'webhook_unreachable', ip, detail: error instanceof Error ? error.message : String(error) });
      res.status(502).json({ ok: false, error: 'delivery_failed' });
    }
  });

  // Oversized or malformed JSON ends up here.
  router.use((error: { status?: number; type?: string }, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error?.status === 413 ? 413 : 400;
    log('rejected', { reason: status === 413 ? 'too_large' : 'malformed_json', ip: String(req.headers['x-real-ip'] || req.ip || 'unknown'), status });
    res.status(status).json({ ok: false, error: status === 413 ? 'too_large' : 'bad_body' });
  });

  return router;
}
