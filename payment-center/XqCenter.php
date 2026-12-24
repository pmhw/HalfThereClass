<?php
namespace Plugin\XqMini;

use App\Models\Order;
use Illuminate\Support\Facades\{Cache,Http};

// Keep the original XBoard gateway ID, cashier, login, plan lookup and paid() handler.
trait XqCenter
{
    private static function centerKeys(): array
    {
        return self::decrypt(file_get_contents('/www/.docker/.data/.xqmini/center.bin'), 'xq-center-api-v1');
    }

    private static function centerMac(string $key, array $parts): string
    {
        $raw = hex2bin(self::centerKeys()[$key]);
        if (strlen($raw) !== 32) throw new \RuntimeException();
        return hash_hmac('sha256', implode("\n", $parts) . "\n", $raw);
    }

    private static function centerPost(string $action, array $fields): array
    {
        $path = '/api/pay-center/' . $action;
        $body = json_encode($fields, JSON_THROW_ON_ERROR);
        $headers = ['Accept'=>'application/json'];
        if ($action !== 'prepare') {
            $ts = (string)time();
            $nonce = bin2hex(random_bytes(16));
            $headers += [
                'X-App'=>'xingqiuyun', 'X-Time'=>$ts, 'X-Nonce'=>$nonce,
                'X-Signature'=>self::centerMac('secret', ['POST',$path,'xingqiuyun',$ts,$nonce,$body]),
            ];
        }
        $r = Http::connectTimeout(3)->timeout($action==='prepare'?13:7)->withoutRedirecting()
            ->withHeaders($headers)->withBody($body,'application/json')
            ->post('https://t.wisonenerge.com'.$path);
        if ($action === 'create' && $r->status() === 423) {
            throw new \App\Exceptions\ApiException('星球云小程序收款暂时关闭，历史订单仍可查询');
        }
        if (!$r->ok() || $r->json('ok') !== true) throw new \RuntimeException('center HTTP '.$r->status());
        return $r->json();
    }

    private static function centerOrder(string $trade, int $cents): array
    {
        $record = Order::where('trade_no', $trade)->first();
        if (!$record || (int)$record->status !== Order::STATUS_PENDING) {
            throw new \RuntimeException('Order unavailable');
        }
        $sku = $record->plan_id . ':' . $record->period;
        $result = self::centerPost('create', ['ref'=>$trade,'product'=>'subscription','cents'=>$cents,'sku'=>$sku]);
        if (($result['ref']??null) !== $trade || ($result['product']??null)!=='subscription'
            || ($result['cents']??null)!==$cents || ($result['paid']??true)!==false
            || !preg_match('/^p[a-f0-9]{31}$/D', $result['scene']??'')
            || !is_int($result['expires']??null) || $result['expires']<=time()+70) {
            throw new \RuntimeException('center order mismatch');
        }
        return $result;
    }

    private static function centerPrepare(array $s, string $code): array
    {
        if ($s['until']<=time()+70) throw new \RuntimeException('expired');
        $r=self::centerPost('prepare',['scene'=>$s['center'],'code'=>$code]);
        if (($r['channel'] ?? '') === 'jsapi_v2') {
            $p = $r['payment'] ?? [];
            if (($r['amount'] ?? null) !== number_format($s['amount']/100, 2, '.', '')
                || ($p['signType'] ?? '') !== 'MD5'
                || !preg_match('/^[A-F0-9]{32}$/D', $p['paySign'] ?? '')
                || !preg_match('/^prepay_id=[a-zA-Z0-9_-]{1,64}$/D', $p['package'] ?? '')
                || !preg_match('/^[0-9]{10}$/D', $p['timeStamp'] ?? '')
                || !preg_match('/^[a-f0-9]{32}$/D', $p['nonceStr'] ?? '')) {
                throw new \RuntimeException('center mismatch');
            }
            return ['channel' => 'jsapi_v2'] + $p;
        }
        if (($r['amount']??null)!==number_format($s['amount']/100,2,'.','') ||
            ($r['channel']??'')!=='xpay' || ($r['payment']['mode']??'')!=='short_series_goods' ||
            empty($r['payment']['paySig']) || empty($r['payment']['signature']) || empty($r['payment']['signData'])) {
            throw new \RuntimeException('center mismatch');
        }
        return $r['payment'];
    }

    private static function centerNotification(int $id)
    {
        try {
            $req=request();
            $ts=(string)$req->header('X-Time');
            $v=(string)$req->header('X-Version');
            $nonce=(string)$req->header('X-Nonce');
            $raw=$req->getContent();
            if (!$req->isMethod('POST') || $req->header('X-App')!=='xingqiuyun'
                || strlen($raw)>8192 || !ctype_digit($ts) || abs(time()-(int)$ts)>300
                || !ctype_digit($v) || !preg_match('/^[0-9a-f]{32}$/D',$nonce)) return false;
            $mac=self::centerMac('notifySecret',['paid','xingqiuyun',$v,$ts,$nonce,$raw]);
            if (!hash_equals($mac,(string)$req->header('X-Signature'))) return false;
            $d=json_decode($raw,true,8,JSON_THROW_ON_ERROR);
            if (($d['event']??'')!=='paid' || ($d['app']??'')!=='xingqiuyun'
                || ($d['type']??'')!=='xboard' || ($d['product']??'')!=='subscription'
                || !preg_match('/^[0-9a-f]{32}$/D',$d['id']??'')
                || !preg_match(($d['channel'] ?? '') === 'xpay' ? '/^[a-zA-Z0-9_.-]{1,64}$/D' : '/^[0-9]{1,32}$/D', $d['transaction'] ?? '')
                || !is_string($d['ref']??null) || !is_int($d['cents']??null) || $d['cents']<1) return false;
            $o=Order::where('trade_no',$d['ref'])->first();
            if (!$o || (string)$o->trade_no!==$d['ref'] || (int)$o->payment_id!==$id
                || self::amount($o)!==$d['cents']) return false;
            $tracked = in_array($d['channel'] ?? '', ['xpay', 'jsapi_v2'], true);
            if ($tracked && ($d['sku'] ?? '') !== ($o->plan_id . ':' . $o->period)) return false;
            // First delivery triggers paid(); acknowledge only after a fresh read confirms fulfilment.
            $ack = $tracked && (int)$o->status === Order::STATUS_PENDING ? null : $d['id'];
            if ((int)$o->status!==Order::STATUS_PENDING &&
                (!in_array((int)$o->status,[Order::STATUS_COMPLETED,Order::STATUS_DISCOUNTED],true)
                || (string)$o->callback_no!==$d['transaction'])) return false;
            if (!Cache::add('xqmini:center:nonce:'.$nonce,1,610)) return false;
            return ['trade_no'=>$d['ref'],'callback_no'=>$d['transaction'],
                'custom_result'=>response()->json($ack === null ? ['pending' => $d['id']] : ['ack' => $ack])];
        } catch (\Throwable $e) { return false; }
    }
}
