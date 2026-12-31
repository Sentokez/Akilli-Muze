import {spatial,qrPose} from './spatial.js'
const $=q=>document.querySelector(q)
export function setup({items,targets}){
 const video=$('video'),anchor=$('#anchor'),card=$('#card'),message=$('#message'),start=$('#start')
 const hasImages=!!targets?.ids?.length
 let view,lossTimer,stream,timer,tracker,current,release,source
 let live=false,session=0,generation=0,lastQR=0
 let qrState,imageState
 const byId=id=>items.find(x=>x.id===id)
 function instructions(){
  let text='Kamerayı müzedeki QR koduna veya tanımlı bir panoya tutun.'
  if(!hasImages)text='Kamerayı müzedeki QR koduna tutun. Henüz tanımlı bir pano yok.'
  else if(imageState==='failed')text='Pano tanıma açılamadı. Bir QR kodu tarayabilirsiniz.'
  else if(qrState==='failed')text='QR tarama açılamadı. Kamerayı tanımlı bir panoya tutun.'
  else if(imageState==='loading')text='QR kodu tarayabilirsiniz. Pano tanıma hazırlanıyor…'
  message.textContent=text
 }
 instructions()
 function clear(){
  clearTimeout(lossTimer)
  if(!current)return
  generation++;release?.();release=null;view=null;current=null;anchor.hidden=true;instructions();$('#reticle').hidden=false;$('#prompt').hidden=false
 }
 function stop(){
  session++;live=false;clearInterval(timer);clear();source=null;qrState=imageState=null
  stream?.getTracks().forEach(t=>t.stop());video.srcObject=null
  tracker?.dispose();tracker?.worker?.terminate();tracker=null
 }
 window.addEventListener('pagehide',()=>{stop();start.hidden=false;$('#prompt h2').hidden=false;instructions()})
 // A readable museum QR takes priority over a background panel.
 function show(kind,x,matrix,projection,w,h){
  if(!live||!x||!matrix)return
  const now=performance.now()
  if(kind==='image'&&source==='qr'&&now-lastQR<650)return
  clearTimeout(lossTimer)
  if(current!==x)clear()
  source=kind
  if(kind==='qr'){
   lastQR=now
   lossTimer=setTimeout(clear,1150)
  }
  if(current!==x){
   current=x
   $('#prompt').hidden=true;$('#reticle').hidden=true;anchor.hidden=false
   card.href='./?id='+x.id
   try{
    view=spatial(anchor,x,card)
    const token=++generation
    release=view.dispose
    card.hidden=true
    if(x.model||x.spatial){$('#prompt').hidden=false;message.textContent='Sahne hazırlanıyor…'}
    view.load().catch(()=>{if(token===generation)$('#card small').textContent='Model açılamadı. Ayrıntılar için dokunun.'})
     .then(()=>{
      if(token!==generation)return
      $('#prompt').hidden=true;instructions()
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)view.play()
      view.renderer.setAnimationLoop(view.render)
     })
   }catch{
    stop();message.textContent='3D görünüm açılamadı. Rehberden devam edebilirsiniz.';start.hidden=false;return
   }
  }
  view.pose(matrix,projection,w,h)
 }
 async function qr(token){
  if(!window.jsQR)await new Promise((ok,bad)=>{const s=document.createElement('script');s.src='./lib/jsQR.js';s.onload=ok;s.onerror=bad;document.head.append(s)})
  if(token!==session)return
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true})
  const scale=Math.min(1,720/Math.max(video.videoWidth,video.videoHeight))
  c.width=video.videoWidth*scale;c.height=video.videoHeight*scale
  timer=setInterval(()=>{
   if(!live||video.readyState<2)return
   const w=c.width,h=c.height
   ctx.drawImage(video,0,0,w,h)
   const code=window.jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'})
   if(!code)return
   let url
   try{url=new URL(code.data)}catch{return}
   if(url.origin!==location.origin||url.pathname!==location.pathname.replace(/index\.html$/,''))return
   const pose=qrPose(code.location,w,h)
   if(pose)show('qr',byId(url.searchParams.get('id')),pose.matrix,pose.projection,w,h)
  },135)
 }
 async function images(token){
  const [{Controller},T,resp]=await Promise.all([import('./lib/mindar-image.prod.js'),import('three'),fetch(targets.file)])
  if(!resp.ok)throw Error()
  const bytes=await resp.arrayBuffer()
  if(token!==session)return
  let dimensions,proj
  tracker=new Controller({inputWidth:video.videoWidth,inputHeight:video.videoHeight,maxTrack:1,onUpdate:({type,targetIndex:i,worldMatrix:m})=>{
   if(type!=='updateMatrix'||token!==session)return
   if(!m){if(source==='image'&&current?.id===targets.ids[i]){clearTimeout(lossTimer);lossTimer=setTimeout(clear,350)}return}
   const [w,h]=dimensions[i],matrix=new T.Matrix4().fromArray(m)
   matrix.multiply(new T.Matrix4().makeTranslation(w/2,h/2,0)).scale(new T.Vector3(w,w,w))
   show('image',byId(targets.ids[i]),matrix,proj,video.videoWidth,video.videoHeight)
  }})
  dimensions=tracker.addImageTargetsFromBuffer(bytes).dimensions
  proj=new T.Matrix4().fromArray(tracker.getProjectionMatrix())
  await tracker.dummyRun(video)
  if(token===session)tracker.processVideo(video)
 }
 async function recognize(token,fn){
  try{
   await fn(token)
   return 'ready'
  }catch(error){
   console.warn('Tanıma başlatılamadı',fn.name,error)
   if(token===session&&fn===images){
    tracker?.dispose();tracker?.worker?.terminate();tracker=null
   }
   return 'failed'
  }
 }
 start.onclick=async()=>{
  if(!navigator.mediaDevices?.getUserMedia){message.textContent='Kamera için HTTPS veya bu bilgisayarda yerel adres gerekli.';return}
  const token=++session
  start.hidden=true;message.textContent='Kamera izni bekleniyor…'
  try{
   const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false})
   if(token!==session){camera.getTracks().forEach(t=>t.stop());return}
   stream=camera;video.srcObject=stream;await video.play()
   if(token!==session)return
   video.width=video.videoWidth;video.height=video.videoHeight
   live=true;message.textContent='Tanıma hazırlanıyor…'
   $('#prompt h2').hidden=true
   imageState=hasImages?'loading':null
   const scan=recognize(token,qr).then(state=>{
    if(token!==session)return
    qrState=state
    if(!current&&state==='ready')instructions()
   })
   const track=hasImages&&recognize(token,images).then(state=>{
    if(token!==session)return
    imageState=state
    if(!current&&state==='ready')instructions()
   })
   await Promise.all([scan,track])
   if(token!==session)return
   if(qrState!=='ready'&&imageState!=='ready')throw Error('Tanıma başlatılamadı')
   if(!current)instructions()
  }catch(e){
   if(token!==session)return
   stop();start.hidden=false;$('#prompt h2').hidden=false
   message.textContent=e.name==='NotAllowedError'?'Kamera izni kapalı. Tarayıcı ayarlarından izin verin veya rehbere dönün.':'Kamera veya tanıma başlatılamadı. Rehbere dönerek içerikleri açabilirsiniz.'
   console.warn(e)
  }
 }
}
