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

// MindAR uses the 128px keyframe by default. At close range only a
// fraction of it remains visible. Sample corners across the 256px level
// in the original target coordinate system, one strong corner per cell.
function detailFrame(frame){
 const {width:w,height:h,data}=frame,points=[]
 const pitch=Math.max(14,Math.ceil(Math.sqrt(w*h/150)))
 for(let row=8;row<h-8;row+=pitch){
  for(let col=8;col<w-8;col+=pitch){
   let best=0,point
   for(let y=row;y<Math.min(row+pitch,h-8);y+=2){
    for(let x=col;x<Math.min(col+pitch,w-8);x+=2){
     let xx=0,xy=0,yy=0
     for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
      const i=(y+v)*w+x+u,dx=data[i+1]-data[i-1],dy=data[i+w]-data[i-w]
      xx+=dx*dx;xy+=dx*dy;yy+=dy*dy
     }
     const score=xx*yy-xy*xy-.05*(xx+yy)**2
     if(score>best){best=score;point={x,y}}
    }
   }
   if(point&&best>1e7)points.push(point)
  }
 }
 return {...frame,points}
}

export function enableDetailTracking(controller){
 const base=controller.tracker
 const {markerDimensions,projectionTransform,inputWidth,inputHeight}=controller
 const levels=base.trackingDataList
 if(!levels?.every(pair=>pair[0]?.data&&pair[1]))return
 const fine=levels.map(pair=>detailFrame(pair[0]))
 const detail=new base.constructor(markerDimensions,fine.map(f=>[f,f]),projectionTransform,inputWidth,inputHeight)
 // Warm the second GPU program before the visitor moves in.
 const warm=base.dummyRun.bind(base)
 base.dummyRun=image=>{warm(image);detail.dummyRun(image)}
 const normal=base.track.bind(base)
 let active=-1
 base.track=(image,pose,id)=>{
  const [w,h]=markerDimensions[id]
  const depth=pose[2][3]+(pose[2][0]*w+pose[2][1]*h)/2
  const coverage=projectionTransform[0][0]*Math.max(w/inputWidth,h/inputHeight)/depth
  if(coverage>(active===id?1.05:1.25)&&fine[id].points.length>=12){
   active=id
   const match=detail.track(image,pose,id)
   // Reject samples projected outside the live image (texture edge clamping).
   const worldCoords=[],screenCoords=[]
   for(let i=0;i<match.screenCoords.length;i++){
    const point=match.screenCoords[i]
    if(point.x>=0&&point.x<inputWidth&&point.y>=0&&point.y<inputHeight){
     worldCoords.push(match.worldCoords[i]);screenCoords.push(point)
    }
   }
   if(worldCoords.length>=4)return {worldCoords,screenCoords}
  }else active=-1
  return normal(image,pose,id)
 }
 const dispose=controller.dispose.bind(controller)
 controller.dispose=()=>{
  for(const list of [detail.featurePointsListT,detail.imagePixelsListT,detail.imagePropertiesListT])
   for(const tensor of list)tensor.dispose()
  dispose()
 }
}
