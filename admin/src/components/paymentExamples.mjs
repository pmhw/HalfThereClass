// Public, deterministic test vector. Never substitute merchant secrets in the browser.
export const expected = '5b86efdf859e4a8aa886e1d4dc67dc860f0b13c66355c39284e0e5e2def55f38';
const body = '{"ref":"order_001","product":"monthly"}';
const nonce = '0123456789abcdef0123456789abcdef';
const path = '/api/pay-center/create';
const url = 'https://t.wisonenerge.com';
const examples = {
  node: {
    base: String.raw`import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

function sign(hex, ...lines) {
  if (!/^[0-9a-f]{64}$/.test(hex ?? '')) throw Error('密钥格式错误')
  return createHmac('sha256', Buffer.from(hex, 'hex'))
    .update(lines.join('\n') + '\n', 'utf8')
    .digest('hex')
}`,
    sample: `const signature = sign('01'.repeat(32),
  'POST', '${path}', 'demo', '1700000000',
  '${nonce}', '${body}')
console.log(signature)`,
    request: (route, payload) => `const app = process.env.PAY_APP
if (!app) throw Error('请设置 PAY_APP')
const path = '${route}'
const body = JSON.stringify(${payload})
const time = String(Math.floor(Date.now() / 1000))
const nonce = randomBytes(16).toString('hex')
const signature = sign(process.env.PAY_REQUEST_KEY,
  'POST', path, app, time, nonce, body)
const response = await fetch('${url}' + path, {
  method: 'POST', body, redirect: 'error',
  signal: AbortSignal.timeout(8000),
  headers: {
    'Content-Type': 'application/json',
    'X-App': app, 'X-Time': time,
    'X-Nonce': nonce, 'X-Signature': signature
  }
})
if (!response.ok) throw Error('HTTP ' + response.status)
const order = await response.json()
if (!order.ok) throw Error('订单请求失败')`,
    notify: `// h 使用 Web Headers，raw 来自 await request.text()
export async function receive(h, raw, settleOnce) {
  const app = h.get('X-App'), v = h.get('X-Version')
  const t = h.get('X-Time'), n = h.get('X-Nonce')
  const sig = h.get('X-Signature')
  if (!app || app !== process.env.PAY_APP ||
      !/^[1-9][0-9]*$/.test(v) || !/^[0-9]{10}$/.test(t) ||
      Math.abs(Date.now()/1000 - Number(t)) > 300 ||
      !/^[a-f0-9]{32}$/.test(n) || !/^[a-f0-9]{64}$/.test(sig))
    throw Error('通知头无效')
  const local = sign(process.env.PAY_NOTIFY_KEY, 'paid', app, v, t, n, raw)
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(local)))
    throw Error('验签失败')
  const event = JSON.parse(raw)
  if (event.app !== app || event.event !== 'paid' || !event.id ||
      await settleOnce(event, n) !== true) throw Error('订单未确认')
  return Response.json({ ack: event.id })
}`,
  },
  php: {
    base: String.raw`<?php
function signLines(string $hex, string ...$lines): string {
    if (!preg_match('/^[a-f0-9]{64}$/D', $hex)) {
        throw new RuntimeException('密钥格式错误');
    }
    return hash_hmac('sha256', implode("\n", $lines) . "\n", hex2bin($hex));
}`,
    sample: `echo signLines(str_repeat('01', 32),
    'POST', '${path}', 'demo', '1700000000',
    '${nonce}', '${body}');`,
    request: (route, payload) => `$app = getenv('PAY_APP');
$path = '${route}';
$body = '${payload}';
$time = (string)time();
$nonce = bin2hex(random_bytes(16));
$sig = signLines(getenv('PAY_REQUEST_KEY'),
    'POST', $path, $app, $time, $nonce, $body);
$ch = curl_init('${url}' . $path);
curl_setopt_array($ch, [
    CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body,
    CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        "X-App: $app", "X-Time: $time",
        "X-Nonce: $nonce", "X-Signature: $sig"
    ]
]);
$raw = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
if ($status !== 200 || $raw === false) throw new RuntimeException("HTTP $status");
$order = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
if (empty($order['ok'])) throw new RuntimeException('订单请求失败');`,
    notify: `// 调用 receive($settleOnce)，由业务层传入事务处理函数
function receive(callable $settleOnce): void {
    $raw = file_get_contents('php://input');
    $app = $_SERVER['HTTP_X_APP'] ?? '';
    $v = $_SERVER['HTTP_X_VERSION'] ?? '';
    $t = $_SERVER['HTTP_X_TIME'] ?? '';
    $n = $_SERVER['HTTP_X_NONCE'] ?? '';
    $sig = $_SERVER['HTTP_X_SIGNATURE'] ?? '';
    if (!$app || $app !== getenv('PAY_APP') ||
        !preg_match('/^[1-9][0-9]*$/D', $v) ||
        !preg_match('/^[0-9]{10}$/D', $t) || abs(time() - (int)$t) > 300 ||
        !preg_match('/^[0-9a-f]{32}$/D', $n)) {
        throw new RuntimeException('通知头无效');
    }
    $local = signLines(getenv('PAY_NOTIFY_KEY'), 'paid', $app, $v, $t, $n, $raw);
    if (!hash_equals($local, $sig)) throw new RuntimeException('验签失败');
    $event = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
    if ($event['app'] !== $app || $event['event'] !== 'paid' ||
        empty($event['id']) || $settleOnce($event, $n) !== true) {
        throw new RuntimeException('订单未确认');
    }
    http_response_code(200);
    header('Content-Type: application/json');
    echo json_encode(['ack' => $event['id']]);
}`,
  },
  python: {
    base: String.raw`import hashlib, hmac, json, os, re, secrets, time

def sign(key, *lines):
    if not re.fullmatch(r"[a-f0-9]{64}", key):
        raise ValueError("密钥格式错误")
    msg = ("\n".join(lines) + "\n").encode("utf-8")
    return hmac.new(bytes.fromhex(key), msg, hashlib.sha256).hexdigest()`,
    sample: `print(sign("01" * 32,
    "POST", "${path}", "demo", "1700000000",
    "${nonce}", '${body}'))`,
    request: (route, payload) => `import requests

app = os.environ["PAY_APP"]
path = "${route}"
body = json.dumps(${payload}, separators=(",", ":"), ensure_ascii=False)
ts = str(int(time.time()))
nonce = secrets.token_hex(16)
sig = sign(os.environ["PAY_REQUEST_KEY"], "POST", path, app, ts, nonce, body)
response = requests.post("${url}" + path,
    data=body.encode("utf-8"), timeout=8, allow_redirects=False,
    headers={"Content-Type": "application/json",
             "X-App": app, "X-Time": ts,
             "X-Nonce": nonce, "X-Signature": sig})
if response.status_code != 200:
    raise RuntimeError(f"HTTP {response.status_code}")
order = response.json()
if not order.get("ok"):
    raise RuntimeError("订单请求失败")`,
    notify: `# Flask 请求对象和业务事务函数
def receive(request, settle_once):
    from flask import jsonify
    raw = request.get_data().decode("utf-8")
    h = request.headers
    app, version = h["X-App"], h["X-Version"]
    ts, nonce = h["X-Time"], h["X-Nonce"]
    if (not app or app != os.environ["PAY_APP"] or
        not re.fullmatch(r"[1-9][0-9]*", version) or
        not re.fullmatch(r"[0-9]{10}", ts) or abs(time.time() - int(ts)) > 300 or
        not re.fullmatch(r"[0-9a-f]{32}", nonce)):
        raise ValueError("通知头无效")
    local = sign(os.environ["PAY_NOTIFY_KEY"], "paid", app, version, ts, nonce, raw)
    if not hmac.compare_digest(local, h["X-Signature"]):
        raise ValueError("验签失败")
    event = json.loads(raw)
    if (event["app"] != app or event["event"] != "paid" or not event["id"]
        or settle_once(event, nonce) is not True):
        raise ValueError("订单未确认")
    return jsonify(ack=event["id"]), 200`,
  },
};
export function example(language, topic, star = false) {
  const e = examples[language];
  const payload = star ? '{"ref":"order_001","product":"subscription","cents":1200}' : body;
  const text =
    topic === 'sign'
      ? e.sample
      : topic === 'notify'
        ? e.notify
        : e.request('/api/pay-center/' + topic, topic === 'create' ? payload : '{"ref":"order_001"}');
  return e.base + '\n\n' + text;
}
