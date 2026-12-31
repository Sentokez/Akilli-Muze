import {keys,visible} from './layers.js'
// Timings are milliseconds from the first frame with a ready target.
export const effects={
 none:'Anında',fade:'Yumuşak geçiş',rise:'Yüksel',pop:'Yaylan',spin:'Dönerek açıl',scan:'Tarayarak aç'
}
export function preset(layer,hasModel){
 return layer==='model'?{effect:'pop',duration:850,delay:0}:{effect:'rise',duration:600,delay:hasModel?350:0}
}
export function validMotion(m){
 return m && Object.hasOwn(effects,m.effect) && Number.isInteger(m.duration) && m.duration>=200 && m.duration<=3000 &&
  Number.isInteger(m.delay) && m.delay>=0 && m.delay<=3000
}
export function motionFor(settings,key,hasModel){
 const m=settings[key].motion
 return validMotion(m)?m:preset(key,hasModel)
}
export function lengthOf(settings,hasModel){
 const end=k=>{const m=motionFor(settings,k,hasModel);return m.delay+(m.effect==='none'?0:m.duration)}
 return Math.max(0,...keys(settings,hasModel).filter(k=>visible(settings,hasModel,k)).map(end))
}
export function sample(m,time){
 const t=m.effect==='none'?Number(time>=m.delay):Math.min(1,Math.max(0,(time-m.delay)/m.duration))
 const f={scale:1,y:0,angle:0,alpha:1,reveal:1}
 if(t===1)return f
 const tail=(1-t)**3
 if(t===0)f.alpha=0
 switch(m.effect){
  case 'fade':f.alpha=t*t*(3-2*t);break
  case 'rise':f.y=-.38*tail;f.alpha=1-tail;break
  case 'pop':f.scale=1+2.45*(t-1)**3+1.45*(t-1)**2;break
  case 'spin':f.angle=-Math.PI*1.35*tail;f.scale=1-.94*tail;break
  case 'scan':f.reveal=t*t*(3-2*t);break
 }
 return f
}
