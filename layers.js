export const labels={model:'3D model',image:'Görsel',video:'Video',card:'Bilgi kartı',text:'Metin',spotify:'Spotify'}
export const types={model:/^models\/[\w-]+\.glb$/,image:/^images\/[\w-]+\.(jpg|webp|png)$/,video:/^videos\/[\w-]+\.(mp4|webm)$/,spotify:/^https:\/\/open\.spotify\.com\/episode\/[a-zA-Z0-9]+$/}
export function kind(k,p){return k==='model'||k==='card'?k:p.kind}
export function keys(settings,hasModel){return Object.keys(settings).filter(k=>k!=='model'||hasModel)}
export function visible(settings,hasModel,k){
 if(k==='model'&&!hasModel)return false
 return settings[k].visible!==false||k==='card'&&!keys(settings,hasModel).some(id=>id!=='card'&&settings[id].visible!==false)
}
export function files(item){
 const result=[item.image,item.model].filter(Boolean)
 for(const [key,p] of Object.entries(item.spatial||{})){
  if(key==='model'||key==='card')continue
  if(!/^obj_[a-z0-9-]+$/.test(key)||!Object.hasOwn(labels,p.kind))throw Error('Geçersiz AR nesnesi.')
  if(Object.hasOwn(types,p.kind)&&!(typeof p.src==='string'&&types[p.kind].test(p.src)))throw Error('AR kaynağını kontrol edin.')
  if(['image','model','video'].includes(p.kind))result.push(p.src)
  if(typeof p.title!=='string'||!p.title.trim()||p.title.length>180||typeof p.body!=='string'||p.body.length>1500)throw Error('AR nesnesinin metnini kontrol edin.')
  if(p.color!==undefined&&!/^#[0-9a-f]{6}$/i.test(p.color))throw Error('Renk geçersiz.')
 }
 return new Set(result)
}
