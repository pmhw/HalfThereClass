import { randomBytes } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { resolve4 } from 'node:dns/promises';
import { request } from 'node:https';
import { requireThat as check } from './wechat.mjs';

const blocked = new BlockList();
for (const [ip, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
])
  blocked.addSubnet(ip, prefix);
export function callbackUrl(value) {
  check(typeof value === 'string' && value.length <= 512 && URL.canParse(value));
  const u = new URL(value);
  check(
    u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      u.href === value &&
      !isIP(u.hostname) &&
      u.hostname.includes('.') &&
      u.pathname !== '/' &&
      !u.hostname.endsWith('.local'),
  );
  return u;
}
// Connect to the checked IP, preserving the original HTTPS hostname for SNI and certificate verification.
export async function postNotification(url, { body, headers, signal }) {
  const u = callbackUrl(url);
  const ips = await resolve4(u.hostname);
  check(ips.length && ips.every((ip) => !blocked.check(ip)));
  return new Promise((resolve, reject) => {
    const req = request(
      u,
      {
        method: 'POST',
        headers,
        signal,
        family: 4,
        agent: false,
        lookup: (_host, _options, done) => done(null, ips[0], 4),
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on('error', reject);
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > 8192) res.destroy(new Error('Invalid acknowledgement'));
          else chunks.push(chunk);
        });
        res.on('end', () =>
          resolve({ ok: res.statusCode === 200, json: () => JSON.parse(Buffer.concat(chunks).toString()) }),
        );
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
export function onboard(center, c, input) {
  const { action, version, actor, app, superAdmin } = input;
  check(superAdmin === true, 403);
  check(version === c.version, 409);
  let issued;
  if (action === 'wechat') {
    const w = input.wechat;
    check(w && typeof w === 'object');
    check(w.useV2 === undefined, 409);
    for (const key of ['apiV2', 'v2Ip']) {
      if (w[key]) {
        check(typeof w[key] === 'string');
        c[key] = w[key].trim();
      }
    }
    for (const field of [
      'mchid',
      'appSecret',
      'privateKey',
      'serial',
      'apiV3',
      'platformKey',
      'platformId',
    ]) {
      if (w[field]) {
        check(typeof w[field] === 'string');
        c[field] = w[field].trim();
      }
      check(c[field]);
    }
    check(
      /^\d{6,20}$/.test(c.mchid) &&
        /^PUB_KEY_ID_\d+$/.test(c.platformId) &&
        c.appSecret.length === 32 &&
        c.platformKey.includes('BEGIN PUBLIC KEY'),
    );
  } else {
    let a = c.apps.find((x) => x.id === app);
    if (action === 'add') {
      check(!a, 409);
      check(
        typeof input.name === 'string' &&
          input.name.trim() &&
          typeof app === 'string' &&
          /^[a-zA-Z0-9_-]{1,64}$/.test(app),
      );
      const url = callbackUrl(input.callback);
      if (app === 'xingqiuyun')
        check(
          url.hostname === 'xingqiuyun.pro' &&
            /^\/api\/v1\/guest\/payment\/notify\/Duixiao\/[a-zA-Z0-9-]+$/.test(url.pathname),
        );
      a = { id: app, name: input.name.trim(), callback: url.href, enabled: false, products: [] };
      c.apps.push(a);
    } else {
      check(action === 'rotate' && a && !a.enabled, 409);
      check(
        !center.get(
          'SELECT id FROM orders WHERE app=? AND ((tx IS NULL AND (expires>unixepoch() OR probe IS NOT NULL)) OR (tx IS NOT NULL AND delivered IS NULL)) LIMIT 1',
          app,
        ),
        409,
      );
    }
    a.secret = randomBytes(32).toString('hex');
    a.notifySecret = randomBytes(32).toString('hex');
    issued = { app: a.id, secret: a.secret, notifySecret: a.notifySecret };
  }
  try {
    center.configure(c);
  } catch (e) {
    check(false, e.status === 409 ? 409 : 400);
  }
  center.log('admin.' + action, [actor, action === 'wechat' ? 'wechat' : app, version + 1].join('/'));
  return issued;
}
