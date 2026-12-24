<?php
namespace Plugin\Duixiao;

use App\Contracts\PaymentInterface;
use App\Exceptions\ApiException;
use App\Models\Order;
use App\Services\Plugin\AbstractPlugin;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class Plugin extends AbstractPlugin implements PaymentInterface
{
    private const APP = 'xingqiuyun';
    private const HOST = 'https://t.wisonenerge.com';

    public function boot(): void
    {
        $this->filter('available_payment_methods', function ($methods) {
            $methods['Duixiao'] = [
                'name' => '对校支付中心',
                'icon' => '💳',
                'plugin_code' => $this->getPluginCode(),
                'type' => 'plugin',
            ];
            return $methods;
        });
    }

    public function form(): array
    {
        return ['product' => [
            'label' => '对校商品编号',
            'type' => 'string',
            'required' => true,
            'description' => '填写 subscription，密钥由服务端环境变量提供',
        ]];
    }

    private function mac(string $keyName, array $fields): string
    {
        $key = getenv($keyName) ?: env($keyName);
        if (!is_string($key) || !preg_match('/^[a-f0-9]{64}$/D', $key)) {
            throw new ApiException('支付中心密钥未配置');
        }
        return hash_hmac('sha256', implode("\n", $fields) . "\n", hex2bin($key));
    }

    public function pay($order): array
    {
        $path = '/api/pay-center/create';
        $ref = (string)$order['trade_no'];
        $cents = (int)$order['total_amount'];
        $product = $this->getConfig('product');
        $time = (string)time();
        $nonce = bin2hex(random_bytes(16));
        $record = Order::where('trade_no', $ref)->first();
        if (!$record || (int)$record->status !== Order::STATUS_PENDING) {
            throw new \RuntimeException('Order unavailable');
        }
        $sku = $record->plan_id . ':' . $record->period;
        $body = json_encode(compact('ref', 'product', 'cents', 'sku'), JSON_THROW_ON_ERROR);
        $signature = $this->mac('DUIXIAO_REQUEST_KEY', ['POST', $path, self::APP, $time, $nonce, $body]);
        $result = Http::timeout(8)->withoutRedirecting()->withHeaders([
            'X-App' => self::APP, 'X-Time' => $time, 'X-Nonce' => $nonce, 'X-Signature' => $signature,
        ])->withBody($body, 'application/json')->post(self::HOST . $path);
        $data = $result->json();
        if (!$result->ok() || empty($data['ok']) || ($data['ref'] ?? null) !== $ref
            || ($data['product'] ?? null) !== $product || ($data['cents'] ?? null) !== $cents
            || ($data['paid'] ?? true) !== false || ($data['expires'] ?? 0) <= time()
            || !preg_match('/^p[a-f0-9]{31}$/D', $data['scene'] ?? '')) {
            throw new ApiException('支付码不可用，请返回订单核对支付状态');
        }
        return ['type' => 0, 'data' => self::HOST . '/pay/' . $data['scene']];
    }

    public function notify($params): array|bool
    {
        $r = request();
        $time = (string)$r->header('X-Time');
        $version = (string)$r->header('X-Version');
        $nonce = (string)$r->header('X-Nonce');
        $raw = $r->getContent();
        if (!$r->isMethod('POST') || $r->header('X-App') !== self::APP || strlen($raw) > 8192
            || !ctype_digit($time) || abs(time() - (int)$time) > 300 || !ctype_digit($version)
            || !preg_match('/^[0-9a-f]{32}$/D', $nonce)) return false;
        $expected = $this->mac('DUIXIAO_NOTIFY_KEY', ['paid', self::APP, $version, $time, $nonce, $raw]);
        if (!hash_equals($expected, (string)$r->header('X-Signature'))) return false;
        $d = json_decode($raw, true);
        if (($d['event'] ?? '') !== 'paid' || ($d['app'] ?? '') !== self::APP
            || ($d['product'] ?? '') !== $this->getConfig('product') || ($d['type'] ?? '') !== 'xboard'
            || !preg_match('/^[0-9a-f]{32}$/D', $d['id'] ?? '')
            || !preg_match(($d['channel'] ?? '') === 'xpay' ? '/^[a-zA-Z0-9_.-]{1,64}$/D' : '/^[0-9]{1,32}$/D', $d['transaction'] ?? '')
            || !is_string($d['ref'] ?? null) || !is_int($d['cents'] ?? null) || $d['cents'] < 1) return false;
        $order = Order::where('trade_no', $d['ref'])->first();
        if (!$order || (string)$order->trade_no !== $d['ref']
            || (int)$order->payment_id !== (int)$this->getConfig('id')
            || (int)$order->total_amount + (int)$order->handling_amount !== $d['cents']) return false;
        $tracked = in_array($d['channel'] ?? '', ['xpay', 'jsapi_v2'], true);
        if ($tracked && ($d['sku'] ?? '') !== ($order->plan_id . ':' . $order->period)) return false;
        // First delivery triggers paid(); acknowledge only after a fresh read confirms fulfilment.
        $ack = $tracked && (int)$order->status === Order::STATUS_PENDING ? null : $d['id'];
        if ((int)$order->status !== Order::STATUS_PENDING &&
            (!in_array((int)$order->status, [Order::STATUS_COMPLETED, Order::STATUS_DISCOUNTED], true)
             || (string)$order->callback_no !== $d['transaction'])) return false;
        if (!Cache::add('duixiao:nonce:' . $nonce, 1, 610)) return false;
        // XBoard locks the order and opens the subscription in its normal paid() flow.
        return ['trade_no' => $d['ref'], 'callback_no' => $d['transaction'],
                'custom_result' => response()->json($ack === null ? ['pending' => $d['id']] : ['ack' => $ack])];
    }
}
