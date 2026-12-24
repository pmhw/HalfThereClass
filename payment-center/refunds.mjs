import { isVirtual, verifyVirtual } from './xpay.mjs';
import { now, requireThat as check } from './wechat.mjs';

export function initRefunds(center) {
  center.db.exec(`
 CREATE TABLE IF NOT EXISTS refund_owners(app TEXT PRIMARY KEY, actor INTEGER NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS refunds(
   id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES orders(id), actor INTEGER NOT NULL,
   cents INTEGER NOT NULL CHECK(cents>0), state TEXT NOT NULL, created INTEGER NOT NULL,
   due INTEGER, attempts INTEGER NOT NULL DEFAULT 0, remote TEXT UNIQUE, detail TEXT
 );
 CREATE INDEX IF NOT EXISTS refund_order ON refunds(orderId);
 CREATE INDEX IF NOT EXISTS refund_due ON refunds(due);`);
}

export function bindOwner(center, { actor, app, owner, previous, superAdmin }) {
  check(superAdmin === true, 403);
  check(owner === null || (Number.isSafeInteger(owner) && owner > 0));
  center.db.exec('BEGIN IMMEDIATE');
  try {
    const old = center.get('SELECT actor FROM refund_owners WHERE app=?', app)?.actor ?? null;
    check(old === previous, 409);
    if (owner !== null)
      check(!center.get('SELECT app FROM refund_owners WHERE actor=? AND app<>?', owner, app), 409);
    center.run('DELETE FROM refund_owners WHERE app=?', app);
    if (owner !== null) center.run('INSERT INTO refund_owners VALUES(?,?)', app, owner);
    center.log('refund.owner', [actor, app, old, owner].join('/'));
    center.db.exec('COMMIT');
  } catch (e) {
    center.db.exec('ROLLBACK');
    throw e;
  }
}

export function balance(center, o) {
  const refunds = center.db
    .prepare('SELECT id,cents,state,created,detail FROM refunds WHERE orderId=? ORDER BY rowid DESC')
    .all(o.id);
  const refunded = Math.max(
    o.cents - (o.leftFee ?? o.cents),
    refunds.reduce((n, r) => n + (r.state === 'SUCCESS' ? r.cents : 0), 0),
  );
  const reserved = refunds.reduce(
    (n, r) => n + (!['SUCCESS', 'CLOSED', 'FAILED'].includes(r.state) ? r.cents : 0),
    0,
  );
  return { refunds, refunded, reserved, available: o.tx ? Math.max(0, o.cents - refunded - reserved) : 0 };
}

export function applyRefund(
  center,
  { app, actor, order, refundId, cents, remaining, superAdmin, merchant, refundVerified },
) {
  check(Number.isSafeInteger(actor) && actor > 0, 403);
  check(typeof refundId === 'string' && /^[a-f0-9]{32}$/.test(refundId) && typeof order === 'string');
  check(Number.isSafeInteger(cents) && cents > 0 && Number.isSafeInteger(remaining), 400);
  center.db.exec('BEGIN IMMEDIATE');
  try {
    check(
      superAdmin === true
        ? refundVerified === true
        : merchant === true && center.get('SELECT 1 FROM refund_owners WHERE app=? AND actor=?', app, actor),
      403,
    );
    const o = center.get(
      'SELECT * FROM orders WHERE app=? AND id=? AND tx IS NOT NULL AND paid IS NOT NULL',
      app,
      order,
    );
    check(o && (!isVirtual(o) || (o.platform === 0 && o.xenv === 0 && o.delivered)), 409);
    const prior = center.get('SELECT * FROM refunds WHERE id=?', refundId);
    if (prior) check(prior.orderId === order && prior.actor === actor && prior.cents === cents, 409);
    else {
      const b = balance(center, o);
      check(!b.reserved && b.available === remaining, 409);
      check(cents <= b.available, 400);
      center.run(
        "INSERT INTO refunds(id,orderId,actor,cents,state,created,due) VALUES(?,?,?,?,'QUEUED',?,?)",
        refundId,
        order,
        actor,
        cents,
        now(),
        now(),
      );
      center.log('refund.request', [actor, app, order, refundId, cents].join('/'));
    }
    center.db.exec('COMMIT');
  } catch (e) {
    center.db.exec('ROLLBACK');
    throw e;
  }
}

// Persist the submission boundary before calling WeChat. Unknown outcomes are queried, never resubmitted as a new refund.
export async function processRefund(center) {
  const r = center.get(
    `UPDATE refunds SET due=?, attempts=attempts+1 WHERE id=(
  SELECT id FROM refunds WHERE due<=? ORDER BY due LIMIT 1) RETURNING *`,
    now() + 60,
    now(),
  );
  if (!r) return false;
  const o = center.get('SELECT * FROM orders WHERE id=?', r.orderId);
  function save(state, detail = null, remote = r.remote) {
    const done = ['SUCCESS', 'FAILED', 'CLOSED'].includes(state);
    const due = done ? null : now() + Math.min(1800, 60 * 2 ** Math.max(0, Math.min(5, r.attempts - 5)));
    if (
      center.run(
        'UPDATE refunds SET state=?,detail=?,remote=?,due=? WHERE id=? AND attempts=?',
        state,
        detail,
        remote,
        due,
        r.id,
        r.attempts,
      ).changes
    )
      center.log('refund.' + state.toLowerCase(), r.id);
  }
  let stage = r.state;
  try {
    const config = isVirtual(o) ? center.config(o.version) : center.config();
    if (isVirtual(o)) {
      check(o.xenv === 0 && o.platform === 0 && o.delivered, 409);
      if (stage === 'QUEUED') {
        const paid = await center.xpay.query(config, o);
        check(
          verifyVirtual(o, paid) &&
            paid.order_type === 0 &&
            Number.isSafeInteger(paid.left_fee) &&
            paid.left_fee <= o.cents &&
            paid.left_fee >= r.cents,
          409,
        );
        if (
          !center.run(
            "UPDATE refunds SET state='VERIFYING' WHERE id=? AND attempts=? AND state='QUEUED'",
            r.id,
            r.attempts,
          ).changes
        )
          return true;
        stage = 'VERIFYING';
        const reply = await center.xpay.refund(config, o, r, paid.left_fee);
        check(
          reply.refund_order_id === r.id &&
            reply.pay_order_id === o.id &&
            reply.pay_wx_order_id === o.tx &&
            reply.refund_wx_order_id,
          409,
        );
        save('PROCESSING', null, reply.refund_wx_order_id);
      } else {
        const d = await center.xpay.query(config, o, r.id);
        check(
          d.order_id === r.id &&
            d.env_type === 1 &&
            d.order_type === 1 &&
            d.refund_fee === r.cents &&
            d.wx_order_id &&
            (!r.remote || d.wx_order_id === r.remote) &&
            d.biz_meta === o.id,
          409,
        );
        save(d.status === 8 ? 'SUCCESS' : d.status === 7 ? 'FAILED' : 'PROCESSING', null, d.wx_order_id);
      }
      return true;
    }
    let result;
    if (stage === 'QUEUED') {
      const tx = await center.gateway.query(config, o);
      check(
        tx.appid === config.appid &&
          tx.mchid === config.mchid &&
          tx.transaction_id === o.tx &&
          tx.out_trade_no === o.id &&
          tx.amount?.total === o.cents &&
          tx.amount.currency === 'CNY' &&
          ['SUCCESS', 'REFUND'].includes(tx.trade_state),
        409,
      );
      if (
        !center.run(
          "UPDATE refunds SET state='VERIFYING' WHERE id=? AND attempts=? AND state='QUEUED'",
          r.id,
          r.attempts,
        ).changes
      )
        return true;
      stage = 'VERIFYING';
      result = await center.gateway.refund(config, o, r);
    } else result = await center.gateway.queryRefund(config, r);
    check(
      result.out_refund_no === r.id &&
        result.transaction_id === o.tx &&
        result.out_trade_no === o.id &&
        result.amount?.total === o.cents &&
        result.amount.refund === r.cents &&
        result.amount.currency === 'CNY' &&
        typeof result.refund_id === 'string' &&
        result.refund_id &&
        (!r.remote || r.remote === result.refund_id) &&
        ['SUCCESS', 'PROCESSING', 'CLOSED', 'ABNORMAL'].includes(result.status),
      409,
    );
    save(result.status, null, result.refund_id);
  } catch (e) {
    if (stage === 'QUEUED') save('FAILED', '未能核实微信原订单，未发起退款');
    else if (
      r.state === 'QUEUED' &&
      ['NOT_ENOUGH', 'PARAM_ERROR', 'NO_AUTH', 'ORDER_NOT_EXIST', 'INVALID_REQUEST'].includes(e.wxCode)
    )
      save('FAILED', '微信拒绝申请 · ' + e.wxCode);
    else save(stage, '结果待核对，请勿重复退款');
  }
  return true;
}
