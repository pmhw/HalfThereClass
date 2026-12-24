import { authHeaders } from './api';
const url = '/api/admin/settings/xqmini';
const call = async (data) => {
  const res = await fetch(url, {
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    method: data ? 'POST' : 'GET',
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(21000),
  });
  if (!res.ok)
    throw Error(
      res.status === 400
        ? '请核对商户号、密钥长度和 PEM 文件格式。'
        : res.status === 403
          ? '仅超级管理员可以配置。'
          : '配置服务暂不可用，请稍后重试。',
    );
  const r = await res.json();
  if (r.code !== 0 || typeof r.data?.configured !== 'boolean') throw Error('请重新登录后再试。');
  return r.data;
};
export function openStarPayment(btn) {
  const dlg = document.createElement('dialog');
  dlg.setAttribute('aria-label', '微信小程序支付');
  dlg.style.cssText =
    'width:min(660px,94vw);max-height:90dvh;border:none;border-radius:18px;padding:0;color:#192944;background:#fff;box-shadow:0 24px 90px #10193344';
  document.body.append(dlg);
  const root = dlg.attachShadow ? document.createElement('div') : dlg;
  dlg.append(root);
  const el = root.attachShadow({ mode: 'open' });
  el.innerHTML = `<style>*{box-sizing:border-box}form{font:14px/1.55 system-ui;padding:24px;margin:0}header,footer{display:flex;align-items:center;justify-content:space-between;gap:10px}h2{font-size:19px;margin:0}p{color:#546780;font-size:13px}section{display:grid;grid-template-columns:1fr 1fr;gap:14px}label{font-weight:550;min-width:0}input,textarea{border:1px solid #cfd9e7;color:#23314a;background:white;border-radius:8px;padding:10px;font:14px system-ui;width:100%;margin-top:5px}textarea{resize:vertical;-webkit-text-security:disc}input:focus,textarea:focus{outline:2px solid #3474d4}button{padding:10px 16px;border:none;border-radius:8px;cursor:pointer;background:#edf2fa;color:#254065;font-weight:600}button[type=submit]{background:#235fcc;color:white}button:disabled{opacity:.5}output{display:block;padding:12px;background:#eef5ff;color:#2458a7;border-radius:9px;margin:14px 0}footer{margin-top:18px;flex-wrap:wrap}footer span{font-size:12px;color:#516280}label:last-child{grid-column:1/-1}@media(max-width:560px){form{padding:16px}section{grid-template-columns:1fr}}</style>
 <form autocomplete="off"><header><h2>微信小程序支付</h2><button type="button">关闭</button></header>
 <p>星球云订阅 · 直连商户<br>小程序 wxc86367b49ae26246</p><output role="status">连接星球云中…</output><section></section>
 <p>保存后密钥不再回显。此配置只用于星球云，不修改原小程序的登录或支付设置。支付结果由微信通知星球云。</p>
 <footer><span>请使用微信支付公钥模式</span><button type="submit" disabled>校验并保存</button></footer></form>`;
  const g = (s) => el.querySelector(s),
    out = g('output'),
    save = g('[type=submit]'),
    form = g('form');
  const fields = [
    ['mch', '商户号'],
    ['serial', '商户 API 证书序列号'],
    ['secret', '小程序 AppSecret'],
    ['v3', 'API v3 密钥'],
    ['merchant', '商户私钥 PEM'],
    ['wechat', '微信支付公钥 PEM'],
    ['kid', '微信支付公钥 ID'],
  ];
  for (const [k, title] of fields) {
    const l = document.createElement('label');
    l.textContent = title;
    const field = document.createElement(['merchant', 'wechat'].includes(k) ? 'textarea' : 'input');
    if (field.tagName === 'INPUT') field.type = 'password';
    else field.rows = 3;
    field.name = k;
    field.disabled = true;
    field.autocomplete = 'new-password';
    field.spellcheck = false;
    l.append(field);
    g('section').append(l);
  }
  const panel = document.createElement('aside');
  panel.hidden = true;
  panel.innerHTML = `<style>aside{background:#f5f8fc;border:1px solid #dfe7f3;border-radius:12px;padding:14px;margin:12px 0}aside h3{margin:0;font-size:16px}aside p{margin:7px 0}aside select{background:white;border:1px solid #bccde3;padding:9px;border-radius:8px;font-size:14px;color:#192944}aside nav{display:flex;flex-wrap:wrap;gap:8px}aside nav button:first-of-type{background:#087957;color:white}aside img{display:block;width:min(230px,100%);margin:10px auto;border-radius:10px}aside img[hidden]{display:none}aside small{overflow-wrap:anywhere;display:block;color:#546780}aside b{display:block;margin:9px 0;font-weight:550}</style>
 <h3>扫码测试 · ¥0.01</h3><p>两个版本均为真实扣款，不自动退款，不开通订阅。体验版需体验权限。使用已保存的配置。</p>
 <nav><select aria-label="小程序版本"><option value="trial">体验版</option><option value="release">正式版</option></select>
 <button type="button">生成测试码</button><button type="button">查看结果</button></nav>
 <b role="status"></b><small></small><img alt="微信支付测试小程序码" hidden>`;
  out.after(panel);
  const sel = panel.querySelector('select'),
    [generate, check] = panel.querySelectorAll('button'),
    pic = panel.querySelector('img'),
    state = panel.querySelector('b'),
    num = panel.querySelector('small');
  let seq = 0,
    timer;
  function resetTest() {
    seq++;
    clearTimeout(timer);
    pic.hidden = true;
    pic.removeAttribute('src');
    num.textContent = '';
    state.textContent = '';
    generate.disabled = check.disabled = false;
  }
  async function requestTest(operation) {
    clearTimeout(timer);
    const id = ++seq;
    if (operation !== 'poll') {
      pic.hidden = true;
      num.textContent = '';
      state.textContent = '正在连接微信支付服务…';
    }
    generate.disabled = check.disabled = true;
    try {
      const r = await call({ operation, env: sel.value });
      if (id !== seq || !dlg.open) return;
      const left = Number(r.left) || 0;
      state.textContent = r.error || r.stage || '暂时无法获取状态';
      num.textContent = r.trade ? '测试单 ' + r.trade : '';
      if (r.image) {
        pic.src = 'data:image/jpeg;base64,' + r.image;
        pic.hidden = false;
      }
      if (r.paid || left <= 70 || r.error) pic.hidden = true;
      if (!r.paid && left > 0) {
        state.textContent += left > 70 ? ' · 剩余 ' + left + ' 秒' : ' · 即将过期，请勿再次发起支付';
        timer = setTimeout(() => requestTest('poll'), 6000);
      }
    } catch (e) {
      if (id === seq) {
        state.textContent = e.message;
        pic.hidden = true;
      }
    } finally {
      if (id === seq) generate.disabled = check.disabled = false;
    }
  }
  sel.onchange = resetTest;
  generate.onclick = () => requestTest('test');
  check.onclick = () => requestTest('check');
  dlg.addEventListener('close', resetTest);

  const update = (r) => {
    resetTest();
    panel.hidden = !r.configured;
    out.textContent = r.configured
      ? '已保存 · 商户尾号 ' + r.tail + ' · 留空保留原值'
      : '未配置 · 首次保存请填写全部资料';
    btn.querySelector('em').textContent = r.configured ? '已保存' : '未配置';
    for (const [k] of fields) {
      const f = form.elements[k];
      f.disabled = false;
      f.required = !r.configured;
      f.placeholder = r.configured
        ? '留空保留'
        : k === 'kid'
          ? 'PUB_KEY_ID_…'
          : k === 'v3'
            ? '32 字节'
            : '请填写';
    }
    save.disabled = false;
  };
  g('button').onclick = () => dlg.close();
  dlg.onclose = () => {
    form.reset();
    dlg.remove();
    btn.focus();
  };
  dlg.showModal();
  call()
    .then(update)
    .catch((e) => (out.textContent = e.message));
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    const data = Object.fromEntries([...new FormData(form)].filter(([, v]) => v.trim()));
    if (!Object.keys(data).length) {
      out.textContent = '请先填写需要更新的资料。';
      return;
    }
    if (!confirm('确认将所填资料保存到星球云？请核对商户号及小程序绑定关系。')) return;
    save.disabled = true;
    try {
      const r = await call(data);
      form.reset();
      update(r);
      out.textContent += ' · 尚需真实支付联调';
    } catch (e) {
      out.textContent = e.message;
    } finally {
      save.disabled = false;
    }
  };
}
