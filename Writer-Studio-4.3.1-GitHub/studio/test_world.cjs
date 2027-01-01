const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const src=fs.readFileSync(__dirname+'/web/world.js','utf8')
const context={document:{body:{append(){}},createElement(){return {}}},window:{},bind(){}}
vm.runInNewContext(src.replace(/\}\)\(\)\s*$/, `
 episodes=[['2','1화'],['4','2화']]
 record={value:{rows:[],ratio:2,scale:1000}}
 Object.assign(window,{check,historyRows,journey,latest,record,extra})
})()`),context)
const {check,historyRows,journey,latest,record,extra}=context.window
const item={kind:'소지품',id:'i',인물:'p',이름:'물약',수량:'1',변동:'획득',회차:'2'}
const use={...item,id:'u',변동:'사용',회차:'4'}
check([use,item])
assert.throws(()=>check([use]),/부족/)
const s={kind:'기술',id:'s',이름:'불',필요등급:'1',최대등급:'2'}
const t={...s,id:'t',선행:'s'}
const learn={kind:'습득',인물:'p',기술:'t',등급:'1',회차:'4',id:'l'}
assert.throws(()=>check([s,t,learn]),/선행/)
assert.throws(()=>check([{...s,선행:'t'},t]),/순환/)
check([s,t,{...learn,기술:'s',회차:'2',id:'a'},learn])
assert.equal(latest(historyRows([use,item],'2'),'인물')[0],item)
assert.equal(latest(historyRows([use,item],''),'인물')[0],use)
record.value.rows=[{kind:'장소',id:'a',좌표:'0,0'},{kind:'장소',id:'b',좌표:'30,80'}]
assert.equal(journey({출발:'a',도착:'b',시속:'5'}),'500 km · 약 100시간')
const cal={kind:'달력',id:'c',이름:'력',월별일수:'20,30',월별계절:'봄,겨울',주당일수:'5'}
record.value.rows=[cal]
const day={kind:'기념일',id:'d',이름:'축제',연도:'2',월:'2',일:'1',달력:'c'}
assert.equal(extra(day),'겨울 · 누적 71일 · 주 1일차')
assert.throws(()=>check([cal,{...day,일:'31'}]),/날짜/)
console.log('World rules passed')
