// A gyro measures rotation, not position. Use its speed only to adjust the
// visual filter. Never integrate it into a synthetic camera position.
export function motionSupport(){
 let last=-Infinity,speed=0,session=0
 function read(e){
  const r=e.rotationRate
  if(!r||![r.alpha,r.beta,r.gamma].every(Number.isFinite))return
  const now=performance.now(),value=Math.hypot(r.alpha,r.beta,r.gamma)
  speed=now-last>250?value:Math.max(value,speed*Math.exp(-(now-last)/80))
  last=now
 }
 function stop(){
  session++;window.removeEventListener('devicemotion',read)
  speed=0;last=-Infinity
 }
 async function enable(){
  stop()
  const id=session,api=window.DeviceMotionEvent
  if(!api)return
  try{
   if(api.requestPermission&&await api.requestPermission()!=='granted')return
   if(id===session)window.addEventListener('devicemotion',read,{passive:true})
  }catch{/* Optional: permission denial must not block the camera. */}
 }
 return {enable,stop,rate:()=>performance.now()-last<300?speed:null}
}

// One outstanding frame at most. A slow tracker skips old frames instead
// of queuing them. Both readers share the same video callback.
export function frameClock(video){
 let version=0,waiting,handle,closed=false,mediaTime=-1
 const native=typeof video.requestVideoFrameCallback==='function'
 function frame(now,meta){
  if(closed)return
  const time=meta?.mediaTime??video.currentTime
  if(video.readyState>=2&&time!==mediaTime&&!document.hidden){
   mediaTime=time;version++
   waiting?.();waiting=null
  }
  handle=native?video.requestVideoFrameCallback(frame):requestAnimationFrame(frame)
 }
 frame()
 let consumed=0
 return {
  get count(){return version},
  async next(){
   if(!closed&&version===consumed)await new Promise(resolve=>{waiting=resolve})
   consumed=version
  },
  stop(){
   closed=true;waiting?.();waiting=null
   if(native)video.cancelVideoFrameCallback(handle)
   else cancelAnimationFrame(handle)
  }
 }
}
