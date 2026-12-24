# 对校多商户收款 · 自有业务模式

本服务只用于同一主体的自有业务。所有业务共用一个绑定了当前小程序的直连微信商户号，按应用编号隔离订单、商品和通知。系统不为其他公司代收或分账。原星球云的数据库、收款服务、订阅开通逻辑均不在此服务内。后台不会列出旧系统订单。

## 按商户选择 V2 JSAPI

超级管理员在「支付中心 → 微信收款配置」核对已保存的账户资料，填写共用微信商户号的独立 API v2 密钥和出口 IPv4。保存凭据不会切换商户。选择业务商户后点击「开启 V2 JSAPI」，只影响该商户新订单。收款启停独立控制。新增商户默认不开启 V2，旧全局设置按原商户继承。关闭 V2 后，普通业务使用 V3，星球云使用虚拟支付，如虚拟支付未就绪请先停用星球云收款。

渠道 jsapi_v2 通过 /pay/unifiedorder 下单，通知地址为 HTTPS /api/pay-center/notify/v2/{配置版本}，查单使用 /pay/orderquery。原 jsapi 和 xpay 订单仍按各自版本处理。V2 订单退款前使用 V2 查单，退款申请及退款查询继续使用现有 V3 接口，因此仍需有效 V3 凭据。微信支付平台权限与实际业务类目需单独核实。上线前用普通用户验证支付、重复通知、订阅开通、部分退款及到账。禁止在请求日志、截图或仓库记录密钥。

## 星球云虚拟支付（未选择星球云 V2 时）

关闭星球云 V2 时，星球云新单只支持道具直购，无 JSAPI 回退。其他业务及历史订单维持原通道。已部署的旧版仍按旧规则收款。切换前须核准服务类目、外部订单场景、商品及终端权限。此方案处理单次购买，不含自动续费。

1. 审核期间勿启用。备份 SQLite、配置和插件，停收并排空旧码。启动新版时会为历史订单增加默认 jsapi 渠道及虚拟支付字段。保留历史版本凭据及微信 V3 回调。勿将密钥放入代码、日志、前端或 Git。
2. 管理员在支付中心选择星球云，打开「配置虚拟支付」。填写微信 OfferID、对应环境的 AppKey 和消息推送 Token。初次可复用当前小程序 AppSecret，也可单独设置。服务端加密保存，留空不覆盖，轮换前先处理在途订单。测试使用独立数据库和商户，隔离实例设置 PAY_CENTER_XPAY_SANDBOX=1 才接受沙箱单，沙箱永不发放真实权益。生产环境不设置该变量。iOS 需另行开通 Apple 内购。
3. 微信消息推送配置 HTTPS /api/pay-center/xpay/notify，选择明文 JSON，完成 GET 握手。若已配置其他消息接收服务，先接好分流，勿覆盖。只处理 xpay_goods_deliver_notify 和 xpay_refund_notify。推送仅触发服务端微信查单，不能直接确认收款或退款。发生外部退款后核对账单和权益，不自动扣减。未接入投诉或 Apple 退款问询。无需物流。
4. 保留 subscription / xboard 商品和单笔限额。每个套餐使用 XBoard 实际 plan_id:period（例如 12:onetime）映射已发布的 productId、名称和原价。允许低于原价的实付金额，不得高于原价或超过单笔限额。超价手续费需业务端先处理。一个订单仅签发一次，取消后先查单再重新创建业务订单。签发后由微信管理交易时效，扫码有效期不是微信关单时间。
5. 使用已打补丁的 XqMini 时更新 trait XqCenter.php，核查旧接口原样透传 payment 对象。独立 Duixiao 则使用更新后的 ZIP。两者都从数据库读取套餐键。第一次通知触发开通，再次查到已完成且流水匹配才返回 ack。微信确认发货前检查星球云回执。沙箱不验证真实套餐开通，需独立联调。
6. 发布含虚拟支付的小程序后再开通商户，验证新旧码、实付、普通用户、微信推送、查单补偿、退款和幂等发货。Apple 订单由用户向 Apple 申请退款。切换失败先停新单，保留新版查单、通知和退款处理，勿让同一订单跨通道支付。

官方资料：[企业接入](https://developers.weixin.qq.com/miniprogram/dev/platform-capabilities/business-capabilities/virtual-payment.html)、[调起支付](https://developers.weixin.qq.com/miniprogram/dev/api/payment/wx.requestVirtualPayment.html)、[查单](https://developers.weixin.qq.com/miniprogram/dev/server/API/VirtualPayment/api_query_order.html)、[退款](https://developers.weixin.qq.com/miniprogram/dev/server/API/VirtualPayment/api_refund_order.html)。

## 对校管理入口

在对校左侧「支付中心」使用财务密码进入。超级管理员可先新增商户，也可先配置微信收款。首次配置使用本项目的小程序 AppID 和 t.wisonenerge.com 域名。保存只做格式、密钥类型及配置一致性检查，仍需微信实单验证。新增商户需提供业务编号和经过核准的公网 HTTPS 通知地址，默认停用。生成的两把密钥只显示一次。新业务要把密钥放到自己的服务端并接入下单及通知接口，商品上架后再启用。

### 星球云生产环境

已接入的星球云沿用原 XqMini 支付方式和收银台，不另装 Duixiao。生产补丁见 xqmini-center.patch，与 XqCenter.php 配套。部署在 XBoard 的 plugins/XqMini 下，原 Plugin.php 的基线 SHA-256 为 27837ffe0a3cc4a0899be8fea6020c871ad622666cf2dfc9ca4922f941b2aebf。旧的 32 位十六进制扫码入口通过星球云缓存对应到中心订单，向原小程序页返回实际套餐和金额。新业务的中心码仍走独立路径。原测试码及回调分支保留。

星球云 API 两把密钥存于 .docker/.data/.xqmini/center.bin，由现有桥接密钥加密。轮换时先处理在途订单，停用业务，更新两端，完成验签后恢复。原微信资料还用于老订单及二维码生成，不能单独删除。更换微信凭据时需同步维护两端。生产业务编号 xingqiuyun，商品 subscription，类型 xboard，初始单笔上限 310 元，调高套餐价或增加手续费时同步调整。回滚前先排空中心订单和通知，避免旧处理器无法确认已付款订单。对校与星球云均已在 /root/htc-switch 留存切换前备份。真实付款、退款与到账需另行验证。

### 独立安装示例（不用于当前生产实例）

全新 XBoard 实例可使用「接入星球云」中的 Duixiao.zip。先安装到 XBoard，新增 Duixiao 支付方式，商品编号填 subscription，保持关闭。将 XBoard 生成的 https://xingqiuyun.pro/api/v1/guest/payment/notify/Duixiao/ 开头的完整回调地址录入对校，业务编号固定为 xingqiuyun。向 XBoard 的 API 实例安全注入 DUIXIAO_REQUEST_KEY 和 DUIXIAO_NOTIFY_KEY 两个环境变量，配置缓存模式下必须使用进程环境。对校商品编号 subscription，类型 xboard，价格为单笔上限，实收金额采用星球云服务端签名的订单应付金额，包含手续费和抵扣。其他应用仍按固定商品价收费。

先用隔离环境验证旧版支付、通用扫码页、同一笔订单的重复回调和订阅开通。微信审核发布新扫码页并确认普通链接二维码能识别新码后，再切换星球云新订单。切换前排空旧支付码，不让同一订单跨通道重新下单。保留原回调和原订单处理服务。插件通过 XBoard 原支付通知处理器发货，不在对校写订阅。停用对校业务可阻止新下单，XBoard 插件在通知处理完前应继续启用。

## 部署边界

1. 使用 Node.js 24（测试版本 24.18.0），独立复制 payment-center 下的 server.mjs、center.mjs、wechat.mjs、onboarding.mjs、refunds.mjs、xpay.mjs。无需 npm 依赖。与半堂课后端运行在同一网络命名空间，使用专用低权限账号和持久磁盘，单实例启动。原发布脚本不会代部署这个服务。
2. PAY_CENTER_DB 设置为仓库和静态资源目录之外的 SQLite 绝对路径。PAY_CENTER_KEY 是配置加密主密钥，PAY_CENTER_TOKEN 是内部管理凭证。各用独立的 32 字节安全随机数，编码为 64 位小写十六进制。仅 TOKEN 与半堂课后端共享，其他密钥不要给后台、小程序或浏览器。通过服务的机密管理注入，不传命令行。限制数据库、WAL、备份及主密钥访问，分开备份主密钥与数据库。
3. 优先通过管理界面完成初始配置。空库部署也可将初始配置通过标准输入传给 node server.mjs configure。示意结构如下，所有占位内容都要替换，PEM 中换行按 JSON 转义。使用受保护的临时文件或密钥管理系统，禁止提交真实配置。

~~~json
{
  "origin":"https://t.wisonenerge.com",
  "appid":"wx替换为小程序ID",
  "appSecret":"小程序密钥",
  "mchid":"直连商户号",
  "serial":"商户API证书序列号",
  "privateKey":"商户私钥PEM",
  "apiV3":"32字节APIv3密钥",
  "platformId":"微信支付公钥ID",
  "platformKey":"微信支付公钥PEM",
  "apps":[{
    "id":"courses",
    "name":"自有课程",
    "enabled":true,
    "secret":"业务请求密钥",
    "notifySecret":"业务通知密钥",
    "callback":"https://business.example.com/pay/notify",
    "products":[{"id":"monthly","name":"课程月卡","type":"subscription","cents":1999,"enabled":true}]
  }]
}
~~~

4. 每个业务两把独立随机密钥，格式同主密钥。回调白名单由运维逐项核准精确 HTTPS URL，不能包含查询串或凭据。限制服务出站网络，只允许必要的微信接口和受信任的业务域名，禁止出站到内网及元数据服务。配置修改会加密保存为新版本。
5. 以进程管理器运行 node server.mjs，监听 127.0.0.1:3218。仅将下列新接口反代到此端口，保留原 /api/mini-checkout/ 和 /pay/ 规则。不要暴露 /internal/manage。网关对创建、查询、扫码和预支付设置合适限流及请求体限制，回调单独设置容量。保留请求原文和微信签名头。示例放入现有 HTTPS server 块并检查匹配顺序。

~~~nginx
location ^~ /api/pay-center/ {
    client_max_body_size 32k;
    proxy_pass http://127.0.0.1:3218;
}
~~~

6. 更新半堂课后端和后台，给指定管理员分配 finance.collections 并设置财务密码。入口在左侧一级菜单「支付中心」。发布包含 pages/xqpay/index 的小程序后才启用新码。原码为 32 位十六进制，新码为 p 加 31 位十六进制。优先使用 page 和 scene 生成小程序码。普通链接模式另需确认微信扫码规则和既有跳转服务接受新格式，不要替换旧规则。
7. 在隔离环境验证小额下单、回调、主动查单、业务幂等发货、过期和停用。不要用真实收款配置运行自动化测试。未接入商户账单下载及银行入账核对，后台金额为成功订单面额合计。

## 业务接入

所有接口使用 POST JSON。业务后端调用 /api/pay-center/create，正文示例为 {"ref":"order_123","product":"monthly"}。查询 /api/pay-center/query 只传 ref。ref 是业务侧唯一订单号。同应用同 ref 重试返回同一笔订单，金额取服务端商品配置。二维码有效期 600 秒，重试不延长。过期后先核实原订单是否支付，补单须用新 ref，业务侧仍须保证同一权益不会重复发放。

请求头为 X-App、X-Time（Unix 秒）、X-Nonce（16 字节随机数的 32 位小写十六进制）、X-Signature。签名示例仅限可信业务服务端。每次重试更新随机数和签名。五分钟时间窗内拒绝重复随机数。

~~~js
import {mac} from './center.mjs'
import {nonce,now} from './wechat.mjs'
const path='/api/pay-center/create'
const app='courses', t=String(now()), n=nonce()
const body=JSON.stringify({ref:'order_123',product:'monthly'})
const headers={'Content-Type':'application/json','X-App':app,'X-Time':t,'X-Nonce':n,
 'X-Signature':mac(process.env.BUSINESS_SECRET,'POST',path,app,t,n,body)}
const response=await fetch(process.env.CENTER_ORIGIN+path,{method:'POST',headers,body,redirect:'error'})
if(!response.ok)throw Error('请求失败')
const {page,scene,id,cents,paid,expires}=await response.json()
~~~

mac 是 HMAC-SHA256，密钥按 hex 解码，参数逐行拼接，每行包括最后一行都以 LF 结束，UTF-8 输入，小写十六进制输出。只签实际发送的 JSON 原文。

支付通知发往应用配置的 callback。用 notifySecret 验证 mac(notifySecret,'paid',X-App,X-Version,X-Time,X-Nonce,原始正文)，常量时间比较并校验时间窗、随机数、应用、订单、商品及金额。正文包含 event、id、app、ref、product、type、cents、transaction、paidAt。业务库内以应用和订单唯一键做幂等，确认本地事务提交后返回 HTTP 200 和 {"ack":"中心订单id"}，重复通知也返回相同确认。小程序支付成功提示不能作为发货依据。

## 维护与恢复

- 新应用通过 node server.mjs add-app 从标准输入接收单个 apps 元素，可先设置 enabled 为 false 和 products 为空数组，再从管理页添加商品并启用。应用编号不可复用。
- node server.mjs rotate 接收包含 version、id、secret、notifySecret 的对象。node server.mjs update-wechat 接收当前 version 以及需替换的微信密钥字段。旧订单仍绑定历史配置，轮换前核对未完成订单，保留旧通知验签密钥直到所有通知完成。旧微信凭证失效时人工核对受影响订单。
- 预支付请求发出前登记查单任务。通知与查单共用条件更新和唯一微信流水号，成功后持久化待通知状态。查询异常重试至过期后约 24 小时，通知最多自动尝试 12 次。监控标准错误中的 failed、rejected 和 exhausted，接入现有告警系统。后台「中心日志」显示最近 30 条全局事件，失败通知耗尽后可手动重试。查单耗尽时需在微信商户平台人工核对，不能凭客户端状态发货。
- 停用仅阻止新下单和新预支付。已签发的微信预支付单可能完成，保持回调、查单、通知服务在线。回滚时先停用新业务并处理在途订单，保留旧接口和旧码路由。
- 在项目根运行 node --test payment-center/center.test.mjs。使用临时内存数据库和本地模拟签名，不连接微信。

## 订单退款

超级管理员为商户创建独立的管理员账号，仅勾选「商户退款」，再到「支付中心」选择对应业务，展开「退款账号」并绑定。一个账号只能绑定一个商户，一个商户同时只有一个退款账号。已有全平台「多商户收款」权限的普通管理员不可作为商户退款账号。超级管理员无需绑定，可对任一商户的已支付订单退款，每笔均需重新输入财务密码。更换或解绑后旧账号不能再提交申请。

已付款订单可输入部分金额或选择全部可退，二次确认后直接提交微信。可退金额按原订单金额减去本中心已退和在途金额计算，金额单位为分。同一订单一次只处理一笔。微信查单和退款返回都需要验签。结果未知时锁定额度并按原退款单号查询，不可换单重试。异常或长期处于核对中的退款需在微信商户平台核实。其他渠道发起的退款无法从本地记录推算，请避免跨渠道重复操作。退款不改变原支付记录，不自动撤销订阅、取消业务通知或扣减权益，业务端需单独处理。
