import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { pool } from './db';
import { groupKey, KPOP_ENABLED } from './kpop';
import { healthChecks } from './monitoring';
import { allows, type Prefs } from './preferences';
import { LANGUAGES, type Language } from './shopify';

/**
 * Staff portal (/admin): what was sent and opened, a master switch, and manual messages to a segment.
 * Team accounts come from ADMIN_USERS="name:password:approver,name2:password".
 * Manual messages always wait for an approver before anything is sent.
 */

type User = { name: string; approver: boolean };
type Segment = { type: 'all' } | { type: 'group'; key: string } | { type: 'product'; handle: string } | { type: 'brand'; vendor: string };
type Texts = Partial<Record<Language, { title: string; body: string }>>;

function users(): Map<string, { password: string; approver: boolean }> {
  const out = new Map<string, { password: string; approver: boolean }>();
  for (const entry of (process.env.ADMIN_USERS ?? '').split(',')) {
    const [name, password, role] = entry.trim().split(':');
    if (name && password) out.set(name, { password, approver: role === 'approver' });
  }
  return out;
}

/** Accounts whose password is the example one or too short (the server refuses to start with them). */
export function weakAdminPasswords() {
  return [...users()].filter(([, u]) => u.password.length < 12 || /change-?me/i.test(u.password)).map(([name]) => name);
}

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function userOf(req: FastifyRequest): User | null {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Basic ')) return null;
  const [name, ...rest] = Buffer.from(header.slice(6), 'base64').toString('utf8').split(':');
  const account = users().get(name ?? '');
  return account && same(rest.join(':'), account.password) ? { name: name!, approver: account.approver } : null;
}

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function segmentLabel(s: Segment) {
  switch (s.type) {
    case 'all': return 'Everyone';
    case 'group': return `Followers of ${s.key}`;
    case 'product': return `Wishlist contains ${s.handle}`;
    case 'brand': return `Wishlist has brand ${s.vendor}`;
  }
}

/** Devices in the segment, with what is needed to respect their settings. */
async function audienceOf(segment: Segment) {
  const base = 'SELECT DISTINCT d.id, d.language, d.alert_prefs FROM devices d';
  const { rows } = await (segment.type === 'group'
    ? pool.query(`${base} JOIN kpop_follows f ON f.device_id = d.id WHERE f.group_key = $1`, [groupKey(segment.key)])
    : segment.type === 'product'
      ? pool.query(`${base} JOIN wishlist_items w ON w.device_id = d.id WHERE w.handle = $1 AND w.bought_at IS NULL`, [segment.handle])
      : segment.type === 'brand'
        ? pool.query(`${base} JOIN wishlist_items w ON w.device_id = d.id WHERE w.vendor ILIKE $1 AND w.bought_at IS NULL`, [segment.vendor])
        : pool.query(base));
  return rows as { id: string; language: Language; alert_prefs: Partial<Prefs> }[];
}

/** Only the devices whose settings allow this family (K-pop news, or promotions which are off by default). */
function allowed(devices: Awaited<ReturnType<typeof audienceOf>>, family: 'kpop' | 'deals') {
  return devices.filter((d) => allows(d.alert_prefs, family === 'kpop' ? 'kpop_release' : 'promotion'));
}

function page(user: User, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kool Seoul notifications</title><style>
body{font:15px/1.45 system-ui,sans-serif;margin:0;background:#f6f6f8;color:#1f2329}
header{background:#fff;border-bottom:1px solid #e5e7eb;padding:14px 24px;display:flex;justify-content:space-between;align-items:center}
h1{font-size:18px;margin:0}h1 b{color:#ff0a7b}main{max-width:1000px;margin:0 auto;padding:24px;display:grid;gap:20px}
section{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:18px 20px}h2{font-size:16px;margin:0 0 12px}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:7px 8px;border-bottom:1px solid #f0f0f2;font-size:14px}th{color:#8a8f98;font-weight:600}
td.n{text-align:right;font-variant-numeric:tabular-nums}button{font:inherit;border-radius:10px;border:1.5px solid #1f2329;background:#fff;padding:7px 14px;cursor:pointer}
button.primary{background:#ff0a7b;border-color:#ff0a7b;color:#fff}button.danger{background:#c2410c;border-color:#c2410c;color:#fff}
input,select,textarea{font:inherit;padding:7px 9px;border:1px solid #d1d5db;border-radius:8px;width:100%;box-sizing:border-box}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700}.ok{background:#dcfce7;color:#15803d}.stop{background:#ffedd5;color:#c2410c}
.muted{color:#8a8f98;font-size:13px}form.inline{display:inline}@media(max-width:700px){.grid{grid-template-columns:1fr}}
</style></head><body><header><h1>Kool <b>Seoul</b> · notifications</h1><span class="muted">Signed in as ${esc(user.name)}${user.approver ? ' (approver)' : ''}</span></header><main>${body}</main></body></html>`;
}

async function dashboard(user: User) {
  const { rows: [paused] } = await pool.query(`SELECT value, updated_by, updated_at FROM app_settings WHERE key = 'sending_paused'`);
  const { rows: stats } = await pool.query(
    `SELECT kind, count(*) FILTER (WHERE status = 'sent')::int AS sent, count(opened_at)::int AS opened,
       count(purchase_order_id)::int AS purchases, count(*) FILTER (WHERE status = 'pending')::int AS waiting,
       count(*) FILTER (WHERE status IN ('skipped', 'grouped'))::int AS held_back
     FROM notifications WHERE created_at > now() - interval '30 days' GROUP BY kind ORDER BY sent DESC`,
  );
  const { rows: messages } = await pool.query('SELECT * FROM manual_messages ORDER BY id DESC LIMIT 20');
  const { rows: groups } = await pool.query(
    `SELECT f.group_key, count(*)::int AS followers FROM kpop_follows f GROUP BY 1 ORDER BY 2 DESC LIMIT 50`,
  );
  const isPaused = paused?.value === true;
  const checks = await healthChecks();
  const systemHtml = `<section><h2>System</h2><table>${checks.map((c) => `<tr><td>${esc(c.name)}</td><td><span class="pill ${c.ok ? 'ok' : 'stop'}">${c.ok ? 'OK' : 'PROBLEM'}</span></td><td class="muted">${esc(c.detail)}</td></tr>`).join('')}</table></section>`;

  const switchHtml = `<section><h2>Master switch</h2><div class="row">
    <span class="pill ${isPaused ? 'stop' : 'ok'}">${isPaused ? 'PAUSED: nothing is sent' : 'Sending normally'}</span>
    <span class="muted">${paused?.updated_by ? `last changed by ${esc(paused.updated_by)}, ${esc(paused.updated_at.toISOString().slice(0, 16).replace('T', ' '))} UTC` : ''}</span>
    <form method="post" action="/admin/pause" class="inline"><input type="hidden" name="paused" value="${isPaused ? 'false' : 'true'}">
    <button class="${isPaused ? 'primary' : 'danger'}">${isPaused ? 'Resume sending' : 'Stop all sending'}</button></form></div>
    <p class="muted">While paused, messages wait. Order messages go out on resume; others are dropped after 48 h.</p></section>`;

  const statsHtml = `<section><h2>Last 30 days</h2><table><tr><th>Notification</th><th class="n">Sent</th><th class="n">Opened</th><th class="n">Open rate</th><th class="n">Purchases</th><th class="n">Waiting</th><th class="n">Held back</th></tr>
    ${stats.map((s) => `<tr><td>${esc(s.kind)}</td><td class="n">${s.sent}</td><td class="n">${s.opened}</td><td class="n">${s.sent ? Math.round((s.opened / s.sent) * 100) + '%' : '–'}</td><td class="n">${s.purchases}</td><td class="n">${s.waiting}</td><td class="n">${s.held_back}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nothing sent yet.</td></tr>'}
    </table><p class="muted">Held back = grouped with another restock, over the daily cap, or skipped (product bought, sold out again…). Run <code>npm run why -- &lt;id&gt;</code> for one notification.</p></section>`;

  const groupOptions = groups.map((g) => `<option value="${esc(g.group_key)}">${esc(g.group_key)} (${g.followers})</option>`).join('');
  // Without the K-pop features (KPOP_ENABLED) there are no followers and no K-pop family in the app.
  const formHtml = `<section><h2>New manual message</h2><form method="post" action="/admin/messages">
    <div class="grid"><label>Audience<select name="segment_type">
      ${KPOP_ENABLED ? '<option value="group">Followers of a group</option>' : ''}<option value="brand">Wishlist has a brand</option>
      <option value="product">Wishlist has a product (handle)</option><option value="all">Everyone</option></select></label>
    <label>${KPOP_ENABLED ? 'Group / brand / product' : 'Brand / product'}<input name="segment_value" list="groups" placeholder="${KPOP_ENABLED ? 'STRAY KIDS' : 'COSRX'}"><datalist id="groups">${groupOptions}</datalist></label>
    <label>Family (their settings apply)<select name="family">${KPOP_ENABLED ? '<option value="kpop">K-pop news</option>' : ''}<option value="deals">Deals (new arrivals &amp; deals: opt-in, 1 a week)</option></select></label></div>
    ${LANGUAGES.map((l) => `<div class="grid" style="margin-top:10px"><label>Title (${l.toUpperCase()})<input name="title_${l}" maxlength="65"></label><label style="grid-column:span 2">Text (${l.toUpperCase()})<input name="body_${l}" maxlength="178"></label></div>`).join('')}
    <div class="grid" style="margin-top:10px"><label>Link (optional)<input name="path" placeholder="/collections/new-product"></label></div>
    <p class="muted">A missing language falls back to English. The message waits for an approver before anything is sent, and then goes through the same rules (do not disturb, daily cap).</p>
    <button class="primary">Submit for approval</button></form></section>`;

  const listHtml = `<section><h2>Manual messages</h2><table><tr><th>#</th><th>Audience</th><th>Title</th><th>By</th><th class="n">Reach</th><th>Status</th><th></th></tr>
    ${messages.map((m) => {
      const t = m.texts.en ?? m.texts.ja;
      const actions = m.status === 'awaiting_approval'
        ? user.approver
          ? `<form method="post" action="/admin/messages/${m.id}/approve" class="inline"><button class="primary">Approve &amp; send</button></form> <form method="post" action="/admin/messages/${m.id}/reject" class="inline"><button>Reject</button></form>`
          : '<span class="muted">waiting for an approver</span>'
        : esc(m.approved_by ? `${m.status} by ${m.approved_by}` : m.status);
      return `<tr><td>${m.id}</td><td>${esc(segmentLabel(m.segment))} · ${esc(m.family)}</td><td>${esc(t?.title)}</td><td>${esc(m.created_by)}</td><td class="n">${m.audience ?? '–'}</td><td>${esc(m.status.replace('_', ' '))}</td><td>${actions}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="muted">None yet.</td></tr>'}</table></section>`;

  return page(user, systemHtml + switchHtml + statsHtml + formHtml + listHtml);
}

const idParam = { params: { type: 'object', properties: { id: { type: 'string', pattern: '^[0-9]{1,18}$' } } } } as const;

export async function adminRoutes(app: FastifyInstance) {
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) =>
    done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );

  // Basic auth for every page; a POST must come from the portal itself (no cross-site form).
  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    // Never shown inside another site's frame (a hidden "Approve & send" click), never cached.
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Content-Security-Policy', "frame-ancestors 'none'");
    reply.header('Cache-Control', 'no-store');
    if (users().size === 0) return reply.code(503).send('Staff portal not configured (ADMIN_USERS).');
    const user = userOf(req);
    if (!user) return reply.code(401).header('WWW-Authenticate', 'Basic realm="Kool Seoul staff", charset="UTF-8"').send('Sign in required');
    if (req.method === 'POST') {
      const origin = req.headers.origin ?? req.headers.referer ?? '';
      if (!URL.canParse(origin) || new URL(origin).host !== req.headers.host) return reply.code(403).send('Forbidden');
    }
    (req as FastifyRequest & { user: User }).user = user;
  });
  const userFrom = (req: FastifyRequest) => (req as FastifyRequest & { user: User }).user;

  app.get('/admin', async (req, reply) => reply.type('text/html').send(await dashboard(userFrom(req))));

  app.post<{ Body: { paused: string } }>('/admin/pause', async (req, reply) => {
    await pool.query(
      `UPDATE app_settings SET value = $1, updated_by = $2, updated_at = now() WHERE key = 'sending_paused'`,
      [JSON.stringify(req.body.paused === 'true'), userFrom(req).name],
    );
    req.log.warn({ paused: req.body.paused, by: userFrom(req).name }, 'Master switch changed');
    return reply.redirect('/admin');
  });

  app.post<{ Body: Record<string, string> }>('/admin/messages', async (req, reply) => {
    const b = req.body;
    const value = (b.segment_value ?? '').trim();
    const segment: Segment | null =
      b.segment_type === 'all' ? { type: 'all' }
      : !value ? null
      : b.segment_type === 'group' && KPOP_ENABLED ? { type: 'group', key: value.toUpperCase() }
      : b.segment_type === 'product' ? { type: 'product', handle: value }
      : b.segment_type === 'brand' ? { type: 'brand', vendor: value }
      : null;
    const family = b.family === 'kpop' && KPOP_ENABLED ? 'kpop' : 'deals';
    const texts: Texts = {};
    for (const l of LANGUAGES) {
      const title = (b[`title_${l}`] ?? '').trim();
      const body = (b[`body_${l}`] ?? '').trim();
      if (title && body) texts[l] = { title, body };
    }
    if (!segment || Object.keys(texts).length === 0) {
      return reply.code(400).type('text/html').send(page(userFrom(req), '<section>An audience and at least one language (title and text) are needed. <a href="/admin">Back</a></section>'));
    }
    const path = (b.path ?? '').trim();
    const audience = allowed(await audienceOf(segment), family).length;
    await pool.query(
      `INSERT INTO manual_messages (segment, family, texts, path, created_by, audience) VALUES ($1, $2, $3, $4, $5, $6)`,
      [segment, family, texts, path.startsWith('/') || path.startsWith('app:/') ? path : null, userFrom(req).name, audience],
    );
    return reply.redirect('/admin');
  });

  app.post<{ Params: { id: string } }>('/admin/messages/:id/reject', { schema: idParam }, async (req, reply) => {
    const user = userFrom(req);
    if (!user.approver) return reply.code(403).send('Only an approver can decide.');
    await pool.query(
      `UPDATE manual_messages SET status = 'rejected', approved_by = $2, decided_at = now() WHERE id = $1 AND status = 'awaiting_approval'`,
      [req.params.id, user.name],
    );
    return reply.redirect('/admin');
  });

  /** Approved: one notification per device that allows the family, in its language; the ground rules apply. */
  app.post<{ Params: { id: string } }>('/admin/messages/:id/approve', { schema: idParam }, async (req, reply) => {
    const user = userFrom(req);
    if (!user.approver) return reply.code(403).send('Only an approver can approve.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [m] } = await client.query(
        `UPDATE manual_messages SET status = 'approved', approved_by = $2, decided_at = now()
         WHERE id = $1 AND status = 'awaiting_approval' RETURNING *`,
        [req.params.id, user.name],
      );
      if (m) {
        const devices = allowed(await audienceOf(m.segment), m.family);
        for (const d of devices) {
          const t = m.texts[d.language] ?? m.texts.en ?? m.texts.ja;
          await client.query(
            `INSERT INTO notifications (device_id, kind, title, body, data, reason) VALUES ($1, 'manual', $2, $3, $4, $5)`,
            [d.id, t.title, t.body, { type: 'manual', family: m.family, manual: m.id, ...(m.path && { path: m.path }) },
              { rule: 'manual', manualId: m.id, segment: m.segment, family: m.family, createdBy: m.created_by, approvedBy: user.name }],
          );
        }
        await client.query('UPDATE manual_messages SET audience = $2 WHERE id = $1', [m.id, devices.length]);
        req.log.info({ manual: m.id, audience: devices.length, approvedBy: user.name }, 'Manual message approved');
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return reply.redirect('/admin');
  });
}

