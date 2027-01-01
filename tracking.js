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
