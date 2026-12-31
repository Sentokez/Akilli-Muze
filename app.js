const go=id=>'./?id='+encodeURIComponent(id)
const $=q=>document.querySelector(q)
const params=new URLSearchParams(location.search)
async function boot(){
 const data=await (await fetch('./stops.json',{cache:'no-store'})).json()
 const items=data.items, item=items.find(i=>i.id===params.get('id'))
 if(params.has('ar')){
  $('#camera').hidden=false
  if(item)$('#back').href=go(item.id)
  const {setup}=await import('./camera.js?v=4')
  setup(data);return
 }
 $('#guide').hidden=false
 const expand=$('#expand')
 function sizeMap(full){
  $('#catalog').classList.toggle('expanded',full)
  expand.setAttribute('aria-expanded',String(full))
  expand.firstChild.textContent=full?'Haritayı küçült ':'Haritayı büyüt '
  if(full)$('#catalog').scrollIntoView()
 }
 expand.onclick=()=>sizeMap(expand.getAttribute('aria-expanded')!=='true')
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&expand.getAttribute('aria-expanded')==='true')sizeMap(false)
 })
 let map
 try{
  const {museumMap}=await import('./museum-map.js')
  map=await museumMap($('#museum'),{items,selected:item?.id})
 }catch(e){$('#museum').textContent='Harita yüklenemedi. Sayfayı yeniden yükleyin.';console.error(e)}
 if(location.hostname==='127.0.0.1'||location.hostname==='localhost'){
  let last=JSON.stringify(data),fetching=false,pending=false
  const refresh=async()=>{
   if(fetching){pending=true;return}
   fetching=true
   try{
    const next=await (await fetch('./stops.json',{cache:'no-store'})).json()
    const text=JSON.stringify(next)
    if(text===last)return
    if(item&&JSON.stringify(next.items.find(x=>x.id===item.id))!==JSON.stringify(item)){location.reload();return}
    map?.update(next.items,item?.id);last=text
   }catch{}finally{fetching=false;if(pending){pending=false;refresh()}}
  }
  if('BroadcastChannel'in window){
   const channel=new BroadcastChannel('muze-rehber')
   channel.onmessage=refresh
  }
  window.addEventListener('focus',refresh)
  window.addEventListener('pageshow',refresh)
  setInterval(()=>{if(!document.hidden)refresh()},4000)
  window.addEventListener('storage',e=>{if(e.key==='muze-update')refresh()})
  refresh()
 }
 if(!item){
  if(params.has('id')){$('#error').hidden=false;$('#error').textContent='Bu içerik bulunamadı.'}
  return
 }
 const x=item
 $('.hero').hidden=false
 document.title=x.title+' • Ankara Üniversitesi'
 $('#number').textContent='İÇERİK '+x.id+'   /   '+(x.model?'3D ESER':x.spotify?'PODCAST':'BİLGİ')
 for(const k of ['title','room','info'])$('#'+k).textContent=x[k]
 $('#scan').href=go(x.id)+'&ar=1'
 if(x.image){$('#photo').src=x.image;$('#photo').alt=x.title;$('#photo').hidden=false}
 if(x.spotify){
  $('#listen').hidden=false;$('#spotify').href=x.spotify
  $('#play').onclick=()=>{
   const frame=document.createElement('iframe')
   frame.src=x.spotify.replace('/episode/','/embed/episode/')
   frame.title=x.title;frame.allow='encrypted-media; fullscreen; picture-in-picture'
   $('#play').replaceWith(frame)
  }
 }
 if(x.model){
  $('#status').textContent='3D eser yükleniyor…'
  try{const {display}=await import('./model.js');await display($('#model'),x);$('#status').hidden=true}
  catch{$('#status').textContent='3D görünüm açılamadı. WebGL destekli bir tarayıcı deneyin.';$('#hint').hidden=true}
 }else{
  $('#hint').hidden=true
  if(x.spotify){
   $('#stage').classList.add('sound')
   const wave=document.createElement('div');wave.id='wave'
   for(let i=0;i<39;i++){const bar=document.createElement('i');bar.style.height=7+Math.sin(i/38*Math.PI)*Math.abs(Math.cos(i*1.63+x.id*1))*85+'%';wave.append(bar)}
   $('#stage').append(wave)
  }else if(x.image){$('#stage').append($('#photo'))}
  else $('#status').textContent='№ '+x.id
 }
}
boot().catch(e=>{$('#error').hidden=false;$('#error').textContent='Rehber yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin.';console.error(e)})
