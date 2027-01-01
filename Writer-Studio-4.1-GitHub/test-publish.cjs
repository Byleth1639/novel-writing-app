const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
const code=fs.readFileSync('extension/target.js','utf8')
async function test({wrong=false,duplicate=false,occupied=false,alter=false}={}){
 let clicks=0
 class El{
  set value(v){this.v=v}
  get value(){return this.v||''}
  constructor(){this.isConnected=true;this.ownerDocument={defaultView:{Event}}}
  attachShadow(){return this}
  querySelector(k){return k==='img,video'?null:this}
  append(){}
  matches(){return true}
  getClientRects(){return [1]}
  dispatchEvent(){if(alter)this.v='edited'}
  click(){clicks++}
 }
 const t=new El(),b=new El(),z=new El(),host=new El()
 z.innerText='등록';host.innerText=wrong?'다른 작품':'내 작품';if(occupied)b.value='existing'
 const p={url:'https://novelpia.com/write',marker:'내 작품',title:'1화',text:'안녕\n\n여기',slot:'x',auto:true}
 const data={'mapping:x':{...p,label:'등록',paths:['t','b','z']}}
 if(duplicate)data['sent:mapping:x:1화']=1
 const ctx={location:{href:p.url},document:{createElement:()=>Object.assign(new El(),{style:{}}),body:host,querySelectorAll:k=>[{t,b,z}[k]]},chrome:{runtime:{sendMessage:async m=>m.op==='claim'?!duplicate:p},storage:{local:{get:async()=>data,set:async o=>Object.assign(data,o)}}},setTimeout:(f,n)=>{if(n<2000)f()}}
 await vm.runInNewContext(code,ctx)
 assert.equal(clicks,wrong||duplicate||occupied||alter?0:1)
 if(occupied)assert.equal(b.value,'existing')
}
Promise.all([test(),test({wrong:true}),test({occupied:true}),test({duplicate:true}),test({alter:true})]).then(()=>console.log('5 publication checks passed'))
