document.addEventListener('click',async e=>{
 const b=e.target.closest('.sendEpisode')
 if(!e.isTrusted||!b||!b.dataset.packet)return
 const show=s=>document.getElementById('notice').textContent=s
 try{
  const result=await chrome.runtime.sendMessage({op:'open',...JSON.parse(b.dataset.packet)})
  show(result?.ok?'연재 탭을 열었습니다. 제목과 본문을 확인하세요.':'연재 주소를 확인하세요.')
 }catch{show('확장 프로그램을 다시 로드하고 새로고침하세요.')}
},false)
document.documentElement.dataset.publisher='installed'
