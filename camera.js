import {motionSupport,frameClock} from './tracking.js'
import {inspect} from './inspect.js'
import {spatial,qrPose} from './spatial.js?v=2'
import {Matrix4,Quaternion,Vector3} from 'three'

// Smooth in camera space, using target widths so QR and panel units agree.
// Small angle errors are especially visible on objects in front of the panel.
function poseFilter(profile='balanced'){
 const strength=profile==='steady'?1.65:profile==='responsive' ? .65 : 1
 const position=new Vector3(),rotation=new Quaternion(),scale=new Vector3()
 const next=new Vector3(),turn=new Quaternion(),size=new Vector3(),result=new Matrix4()
 // Keep estimating even when the displayed pose is locked. Compare against
 // a fixed reference, not the last frame, so a slow pan still releases it.
 const held=new Vector3(),heldTurn=new Quaternion(),heldSize=new Vector3()
 let stamp=0,key=null,pending=false,quietSince=0,locked=false
 const blendPos=new Vector3(),blendRot=new Quaternion(),blendSize=new Vector3()
 function resetReference(now){
  held.copy(position);heldTurn.copy(rotation);heldSize.copy(scale)
  quietSince=now;locked=false
 }
 function weight(error,low,high,dt){
  const u=Math.min(1,Math.max(0,(error-low)/(high-low)))
  // Time-based response keeps the same damping at different capture rates.
  return 1-Math.exp(-dt*(5+110*u*u*(3-2*u)))
 }
 return (id,matrix,now,rate=null)=>{
  matrix.decompose(next,turn,size)
  turn.normalize()
  // Do not trust malformed, flipped-behind-camera or sheared estimates.
  if(next.z>=0||Math.max(size.x,size.y,size.z)>1.25*Math.min(size.x,size.y,size.z))return null
  const dt=(now-stamp)/1000
  let blend=1
  if(!Number.isFinite(next.lengthSq()+turn.lengthSq()+size.lengthSq())||size.x<1e-6)return null
  if(key!==id||dt>.32){
   position.copy(next);rotation.copy(turn);scale.copy(size);key=id;resetReference(now)
  }else{
   const lateral=Math.hypot(next.x-position.x,next.y-position.y)/scale.x
   const depth=Math.abs(next.z-position.z)/Math.max(Math.abs(position.z),scale.x)
   const angle=rotation.angleTo(turn)
   // Ignore a single implausible jump, but accept sustained movement.
   if(!pending&&dt<.1&&(lateral>.35||depth>.25||angle>.42)){
    pending=true
    return result
   }
   // Never lock translation solely because angular velocity is low.
   const still=rate!==null&&rate<1.6
   const turning=rate!==null&&rate>9
   const damping=strength*(still?1.45:turning ? .65 : 1)
   const xy=weight(lateral/Math.sqrt(strength),.004,.041,dt)
   const z=weight(depth/strength,.008,.06,dt)
   const spin=weight(angle/damping,.033,.14,dt)
   const spinGain=turning?Math.max(spin,1-Math.exp(-dt*32)):spin
   position.x+=(next.x-position.x)*xy
   position.y+=(next.y-position.y)*xy
   position.z+=(next.z-position.z)*z
   rotation.slerp(turn,spinGain)
   scale.lerp(size,z)

   const drift=Math.hypot(position.x-held.x,position.y-held.y)/heldSize.x
   const zoom=Math.abs(position.z-held.z)/Math.max(Math.abs(held.z),heldSize.x)
   const tilt=heldTurn.angleTo(rotation)
   // A head-on panel is particularly sensitive to tiny perspective errors.
   const frontal=Math.abs(matrix.elements[10]/size.z)>.94
   const motion=Math.max(drift/(.006*strength),zoom/(.009*strength),tilt/(damping*(frontal ? .033 : .019)))
   if(turning||motion>(locked?1.65:.65))resetReference(now)
   else if(!locked&&now-quietSince>=180){
    resetReference(now)
    locked=true
   }else if(locked){
    // Ease out of the dead zone rather than jumping when a slow pan starts.
    const u=Math.max(0,motion-.65)
    blend=u*u*(3-2*u)
   }
  }
  pending=false;stamp=now
  if(blend===0)return result.compose(held,heldTurn,heldSize)
  if(blend===1)return result.compose(position,rotation,scale)
  return result.compose(blendPos.lerpVectors(held,position,blend),
   blendRot.slerpQuaternions(heldTurn,rotation,blend),blendSize.lerpVectors(heldSize,scale,blend))
 }
}

const $=q=>document.querySelector(q)
export function setup({items,targets}){
 const video=$('video'),anchor=$('#anchor'),card=$('#card'),message=$('#message'),start=$('#start')
 const gyro=motionSupport(),examine=$('#examine'),choice=$('#gyroChoice')
 let clock,finishInspect,models=[]
 const allowMotion=!!window.DeviceMotionEvent&&window.isSecureContext
 choice.hidden=!allowMotion
 const hasImages=!!targets?.ids?.length
 let view,lossTimer,stream,timer,tracker,current,release,source,qrWorker
 let statsTimer,positions=0,draws=0
 const diagnostic=new URLSearchParams(location.search).get('stats')==='1'
 function startStats(){
  if(!diagnostic)return
  let label=$('#arStats')
  if(!label){
   label=document.createElement('output');label.id='arStats'
   label.style.cssText='position:absolute;top:78px;left:5%;max-width:90%;z-index:4;background:#05142ce6;padding:7px 10px;border-radius:9px;font:12px monospace;pointer-events:none'
   $('#camera').append(label)
  }
  let last=performance.now(),frames=0
  statsTimer=setInterval(()=>{
   const now=performance.now(),seconds=(now-last)/1000
   const mode=current?(source==='image'?'Pano':'QR'):'Aranıyor'
   const count=clock?.count||0
   label.textContent=mode+' · '+(gyro.rate()===null?'Görsel':'Jiroskop')+' · Kamera '+((count-frames)/seconds).toFixed(0)+' · Konum '+(positions/seconds).toFixed(1)+'/sn · Çizim '+(draws/seconds).toFixed(1)+'/sn'
   frames=count;last=now;positions=draws=0
  },1000)
 }
 let stabilize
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
 function fadeAfter(delay){
  clearTimeout(lossTimer)
  lossTimer=setTimeout(()=>{
   anchor.classList.add('losing')
   lossTimer=setTimeout(clear,220)
  },delay)
 }
 function clear(){
  clearTimeout(lossTimer)
  examine.hidden=true;models=[]
  finishInspect?.();finishInspect=null
  if(!current)return
  generation++;release?.();release=null;view=null;current=null;anchor.hidden=true;instructions();$('#reticle').hidden=false;$('#prompt').hidden=false
 }
 function stopCapture(){
  session++;live=false;clearTimeout(timer);clearInterval(statsTimer)
  qrWorker?.terminate();qrWorker=null
  clearTimeout(lossTimer);gyro.stop();clock?.stop();clock=null
  $('#arStats')?.remove();draws=positions=0
  source=null;qrState=imageState=null
  stream?.getTracks().forEach(t=>t.stop());video.srcObject=null
  tracker?.dispose();tracker?.worker?.terminate();tracker=null
 }
 function stop(){
  stopCapture();clear();choice.hidden=!allowMotion
 }
 examine.onclick=()=>{
  if(!live||!models.length)return
  stopCapture();anchor.classList.remove('losing');examine.hidden=true
  $('#prompt').hidden=true;$('#reticle').hidden=true
  finishInspect=inspect(view,current,models)
 }
 $('#resumeAR').onclick=()=>{clear();start.click()}
 window.addEventListener('pagehide',()=>{stop();start.hidden=false;$('#prompt h2').hidden=false;instructions()})
 // A readable museum QR takes priority over a background panel.
 function show(kind,x,matrix,projection,w,h){
  if(!live||!x||!matrix)return
  const now=performance.now()
  if(kind==='image'&&source==='qr'&&now-lastQR<650)return
  const filter=current===x?stabilize:poseFilter(x.stability)
  matrix=filter(kind,matrix,now,gyro.rate())
  if(!matrix)return
  clearTimeout(lossTimer)
  anchor.classList.remove('losing')
  if(current!==x)clear()
  source=kind
  if(kind==='qr'){
   lastQR=now
   fadeAfter(930)
  }
  if(current!==x){
   stabilize=filter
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
      models=[...view.nodes.values()].filter(n=>n.type==='model'&&!n.failed&&x.spatial?.[n.k]?.visible!==false)
      examine.hidden=!models.length
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)view.play()
      view.renderer.setAnimationLoop(()=>{if(view.render())draws++})
     })
   }catch{
    stop();message.textContent='3D görünüm açılamadı. Rehberden devam edebilirsiniz.';start.hidden=false;return
   }
  }
  positions++
  view.pose(matrix,projection,w,h)
 }
 async function qr(token){
  let worker
  try{
   worker=qrWorker=new Worker(new URL('./qr-worker.js',import.meta.url))
   await new Promise((resolve,reject)=>{
    const timeout=setTimeout(reject,5000)
    worker.onmessage=()=>{clearTimeout(timeout);resolve()}
    worker.onerror=()=>{clearTimeout(timeout);reject()}
   })
  }catch{
   worker?.terminate();worker=null
   if(token!==session)return
   if(!window.jsQR)await new Promise((ok,bad)=>{
    const s=document.createElement('script');s.src='./lib/jsQR.js';s.onload=ok;s.onerror=bad;document.head.append(s)
   })
  }
  if(token!==session)return
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true})
  const scale=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight))
  const w=c.width=Math.round(video.videoWidth*scale),h=c.height=Math.round(video.videoHeight*scale)
  let began=0,lastFrame=-1
  function accept(code){
   if(!code)return
   let url
   try{url=new URL(code.data)}catch{return}
   if(url.origin!==location.origin||url.pathname!==location.pathname.replace(/index\.html$/,''))return
   const pose=qrPose(code.location,w,h)
   if(pose)show('qr',byId(url.searchParams.get('id')),pose.matrix,pose.projection,w,h)
  }
  function done(code){
   if(token!==session)return
   accept(code)
   if(token!==session)return
   const period=current?(source==='image'?400:65):150
   timer=setTimeout(scan,Math.max(8,period-(performance.now()-began)))
  }
  function scan(){
   if(token!==session)return
   if(video.readyState<2||document.hidden){timer=setTimeout(scan,180);return}
   if(lastFrame===clock.count){timer=setTimeout(scan,18);return}
   lastFrame=clock.count
   began=performance.now()
   ctx.drawImage(video,0,0,w,h)
   const pixels=ctx.getImageData(0,0,w,h).data
   if(worker)worker.postMessage({pixels,w,h},[pixels.buffer])
   else done(window.jsQR(pixels,w,h,{inversionAttempts:'dontInvert'}))
  }
  if(worker){
   worker.onmessage=e=>done(e.data)
   worker.onerror=()=>{
    if(token!==session)return
    worker.terminate();qrState='failed'
    if(!current)instructions()
   }
  }
  scan()
 }
 async function images(token){
  const [{Controller},T,resp]=await Promise.all([import('./lib/mindar-image.prod.js?v=5'),import('three'),fetch(targets.file)])
  if(!resp.ok)throw Error()
  const bytes=await resp.arrayBuffer()
  if(token!==session)return
  let dimensions,proj
  // MindAR samples using the video element's width/height attributes.
  // Keep the full stream for the CSS camera preview and QR reader.
  const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight))
  const width=video.width=Math.round(video.videoWidth*scale)
  const height=video.height=Math.round(video.videoHeight*scale)
  tracker=new Controller({inputWidth:width,inputHeight:height,maxTrack:1,warmupTolerance:1,missTolerance:2,onUpdate:({type,targetIndex:i,worldMatrix:m})=>{
   if(type!=='updateMatrix'||token!==session)return
   if(!m){
    if(source==='image'&&current?.id===targets.ids[i])fadeAfter(180)
    return
   }
   const [w,h]=dimensions[i],matrix=new T.Matrix4().fromArray(m)
   matrix.multiply(new T.Matrix4().makeTranslation(w/2,h/2,0)).scale(new T.Vector3(w,w,w))
   show('image',byId(targets.ids[i]),matrix,proj,width,height)
  }})
  tracker.nextVideoFrame=clock.next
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
 start.disabled=false
 start.onclick=async()=>{
  if(!navigator.mediaDevices?.getUserMedia){message.textContent='Kamera için HTTPS veya bu bilgisayarda yerel adres gerekli.';return}
  const token=++session
  choice.hidden=true;start.hidden=true
  if(allowMotion&&$('#gyro').checked){
   message.textContent='Hareket sensörü izni bekleniyor…'
   await gyro.enable()
   if(token!==session)return
  }
  message.textContent='Kamera izni bekleniyor…'
  try{
   const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false})
   if(token!==session){camera.getTracks().forEach(t=>t.stop());return}
   stream=camera;video.srcObject=stream;await video.play()
   if(token!==session)return
   video.width=video.videoWidth;video.height=video.videoHeight
   clock=frameClock(video);live=true;startStats();message.textContent='Tanıma hazırlanıyor…'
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
