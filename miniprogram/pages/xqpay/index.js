const { requestPayment } = require('../../services/payment.js')
const baseUrl = require('../../config/index.js').baseUrl
// 旧码始终使用星球云接口，新码以 p 开头，不跨系统回退。
const validScene = /^(?:[0-9a-f]{32}|p[0-9a-f]{31})$/
function post(path,data){
 const api = baseUrl + (data.scene.startsWith("p") ? "/pay-center/" : "/mini-checkout/")
 return new Promise((resolve,reject)=>wx.request({url:api+path,method:'POST',timeout:15000,data,
 header:{'content-type':'application/json','Accept':'application/json'},
 success:r=>r.statusCode===200&&r.data&&r.data.ok?resolve(r.data):reject({status:r.statusCode}),fail:reject}))
}
function problem(e){
 const reason={404:'未找到订单，请返回商户页面重新扫码',410:'支付码已过期，请重新生成后扫码',409:'订单状态已变化，请返回原订单核对',429:'查询过于频繁，请稍后重试',422:'支付参数无效，请重新扫码',503:'支付服务暂不可用，请稍后重试'}
 if(e&&e.status)return reason[e.status]||'暂时无法查询订单，请稍后重试（'+e.status+'）'
 const msg=e&&e.errMsg||''
 if(/domain list|合法域名/i.test(msg))return '支付域名未配置，请联系商户'
 if(/timeout/i.test(msg))return '查询超时，请检查网络后重试'
 return '无法连接支付服务，请检查网络或联系商户'
}
Page({
 data:{name:'',amount:'',busy:false,message:'正在核对订单…',paid:false,checking:false},
 onLoad(options){
  // 微信小程序码传 scene，普通链接二维码传一次 URL 编码的 q。
  let scene=typeof options.scene==='string'?options.scene:''
  if(options.q){
   let url=''
   try{url=decodeURIComponent(options.q)}catch{}
   const match=/^https:\/\/t\.wisonenerge\.com\/pay\/(?:\?scene=)?([0-9a-f]{32}|p[0-9a-f]{31})$/.exec(url)
   scene=match&&(!scene||scene===match[1])?match[1]:''
  }
  this.scene=scene
  if(!validScene.test(this.scene)){this.setData({message:'请从商户订单页重新扫码'});return}
  this.setData({sceneValid:true})
  this.refresh()
 },
 onUnload(){this.dead=true;clearTimeout(this.timer)},
 async refresh(){
  if(this.dead||this.data.busy||!validScene.test(this.scene))return
  this.setData({busy:true})
  try{
   const x=await post('status',{scene:this.scene})
   if(this.dead)return
   this.setData({name:x.name,amount:x.amount,paid:x.paid,message:x.paid?'支付已确认，请返回商户页面查看结果':this.data.checking?'正在等待微信确认，请勿重复付款':'请核对商品、实付金额及微信支付页面的收款方'})
   if(!x.paid&&this.data.checking&&++this.tries<10)this.timer=setTimeout(()=>this.refresh(),2500)
  }catch(e){if(!this.dead)this.setData({message:problem(e)+(this.data.checking?'。请勿重复付款':''),name:''})}
  finally{if(!this.dead)this.setData({busy:false})}
 },
 async pay(){
  if(this.data.busy||this.data.paid||this.data.checking||!this.data.name)return
  this.setData({busy:true,message:'正在向微信申请支付…'})
  let launched=false
  try{
   const {code}=await new Promise((success,fail)=>wx.login({success,fail}))
   if(!code)throw Error()
   const x=await post('prepare',{scene:this.scene,code})
   if(this.dead)return
   if(x.amount!==this.data.amount||x.name!==this.data.name)throw Error()
   launched=true
   await requestPayment(x.payment)
  }catch(e){
   if(this.dead)return
   if(!launched||/cancel/.test(e?.errMsg||'')){
    this.setData({busy:false,message:launched?'已取消支付':(e&&e.status?problem(e):'暂时无法支付，请返回原订单核对')})
    return
   }
  }
  if(!this.dead){this.tries=0;this.setData({busy:false,checking:true,message:'等待微信确认'});this.refresh()}
 }
})
