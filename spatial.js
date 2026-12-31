import {kind,keys,visible} from './layers.js'
import {motionFor,sample,lengthOf} from './entrance.js'
import * as T from 'three'
import {GLTFLoader} from './lib/three/addons/loaders/GLTFLoader.js'

// One scene unit is the active target's width. +Z points towards the visitor.
export function defaults(item){
 const pose=(y,z)=>({x:0,y,z,rx:0,ry:0,rz:0,size:1})
 return {
  model:{...pose(.16-(item.offset||0)/250,.38),size:item.scale||1,ry:item.rotation||0},
  card:pose(item.model?-.58:0,.45)
 }
}
export function applyPose(group,p){
 group.position.set(p.x,p.y,p.z)
 group.rotation.set(...[p.rx,p.ry,p.rz].map(T.MathUtils.degToRad))
 group.scale.setScalar(p.size)
}
function disposeTree(root){
 root.traverse(n=>{
  n.geometry?.dispose()
  for(const m of [n.material].flat().filter(Boolean)){
   for(const v of Object.values(m))if(v?.isTexture)v.dispose()
   m.dispose()
  }
 })
}
export function spatial(host,item,card,settings=item.spatial||defaults(item)){
 const ar=host.id==='anchor'
 const renderer=new T.WebGLRenderer({alpha:true,antialias:!ar})
 renderer.setPixelRatio(Math.min(devicePixelRatio,ar?1.25:2))
 renderer.toneMapping=T.ACESFilmicToneMapping
 const canvas=renderer.domElement
 host.prepend(canvas)
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(45,1,.01,10000)
 const root=new T.Group(),nodes=new Map(),groups=Object.create(null)
 scene.add(root,new T.HemisphereLight(0xfff8ea,0xc8d7ef,2.35))
 renderer.localClippingEnabled=true
 for(const [x,y,z,k] of [[4,6,3,3],[-4,2,-3,2]]){
  const lamp=new T.DirectionalLight(0xffffff,k);lamp.position.set(x,y,z);scene.add(lamp)
 }
 const hasModel=!!item.model
 let custom=false,elapsed=null,started=null,disposed=false,active=false
 const duration=()=>lengthOf(settings,hasModel)
 function seek(time){started=null;elapsed=time}
 function play(){elapsed=0;started=performance.now()}
 function stop(){seek(null)}
 function create(k){
  const p=settings[k],type=kind(k,p),src=k==='model'?item.model:p.src
  const group=new T.Group(),facing=new T.Group(),pivot=new T.Group()
  root.add(group);group.add(facing);facing.add(pivot)
  groups[k]=group
  const n={k,group,facing,pivot,type,src,materials:new Map(),plane:new T.Plane(),scan:false}
  nodes.set(k,n)
  if(type==='model'||type==='image'){
   n.ready=loadMesh(n).catch(e=>{n.failed=true;console.warn(e.message)})
  }else{
   const tag={video:'video',text:'div',card:'a',spotify:'a'}[type]
   const el=k==='card'?card:document.createElement(tag)
   el.className='spatialCard ar-'+type
   el.dataset.key=k;el.hidden=true;n.el=el
   if(k!=='card')host.append(el)
   if(type==='video'){
    el.playsInline=true;el.controls=true;el.preload='metadata';el.src=new URL(src,import.meta.url).href
    el.onplay=()=>{for(const other of nodes.values())if(other!==n&&other.type==='video')other.el.pause()}
    el.onerror=()=>{n.failed=true}
   }
   if(type==='spotify'){el.href=src;el.target='_blank';el.rel='noopener noreferrer'}
   if(type==='card'&&k!=='card')el.href=new URL('./?id='+item.id,import.meta.url).href
   if(type==='card'||type==='spotify')el.innerHTML='<label></label><b></b><small></small>'
  }
  return n
 }
 async function loadMesh(n){
  const url=new URL(n.src,import.meta.url).href
  let mesh
  if(n.type==='image'){
   const map=await new T.TextureLoader().loadAsync(url)
   map.colorSpace=T.SRGBColorSpace
   const ratio=map.image.width/map.image.height
   mesh=new T.Mesh(new T.PlaneGeometry(1.2*Math.min(1,ratio),1.2*Math.min(1,1/ratio)),new T.MeshBasicMaterial({
    map,side:T.DoubleSide,transparent:true,alphaTest:.01,toneMapped:false
   }))
  }else{
   const gltf=await new GLTFLoader().loadAsync(url)
   const box=new T.Box3().setFromObject(gltf.scene)
   if(box.isEmpty())throw Error('Boş model')
   mesh=new T.Group()
   gltf.scene.position.sub(box.getCenter(new T.Vector3()))
   mesh.add(gltf.scene);mesh.scale.setScalar(1.22/box.getSize(new T.Vector3()).length())
  }
  if(disposed||nodes.get(n.k)!==n){disposeTree(mesh);return}
  mesh.traverse(child=>{
   for(const m of [child.material].flat().filter(Boolean))n.materials.set(m,{opacity:m.opacity,transparent:m.transparent,planes:m.clippingPlanes})
  })
  n.pivot.add(mesh)
 }
 function content(k){
  const n=nodes.get(k),p=settings[k],el=n?.el
  if(!el)return
  if(n.type==='video'){el.setAttribute('aria-label',p.title);return}
  if(n.type==='text'){el.textContent=p.title;el.style.color=p.color||'#ffffff';return}
  el.querySelector('label').textContent=n.type==='spotify'?'▶  SPOTIFY   ↗':'İÇERİK '+item.id+(k==='card'&&item.spotify?' • PODCAST':'')+' ↗'
  el.querySelector('b').textContent=k==='card'?item.title:p.title
  el.querySelector('small').textContent=k==='card'?item.info:p.body
 }
 function remove(n){
  nodes.delete(n.k);delete groups[n.k];root.remove(n.group);disposeTree(n.group)
  if(n.type==='video'){n.el.onerror=null;n.el.pause();n.el.removeAttribute('src');n.el.load()}
  if(n.el&&n.el!==card)n.el.remove()
 }
 function sync(){
  const ids=keys(settings,hasModel)
  for(const n of nodes.values())if(!ids.includes(n.k)||n.src!==(n.k==='model'?item.model:settings[n.k].src))remove(n)
  for(const k of ids){
   const n=nodes.get(k)||create(k)
   applyPose(n.group,settings[k]);content(k)
  }
 }
 sync()
 async function load(){
  await Promise.all([...nodes.values()].map(n=>n.ready))
  return [...nodes.values()].filter(n=>n.failed).map(n=>n.k)
 }
 function animate(n,f){
  const {pivot,group,materials,plane}=n
  pivot.visible=f.alpha>0;pivot.scale.setScalar(Math.max(.001,f.scale));pivot.rotation.y=f.angle
  pivot.position.set(0,f.y,0).applyQuaternion(group.quaternion.clone().invert())
  const scan=f.reveal<1
  if(scan){
   n.facing.updateWorldMatrix(true,false)
   plane.setComponents(0,-1,0,(f.reveal-.5)*1.24).applyMatrix4(n.facing.matrixWorld)
  }
  for(const [m,base] of materials){
   if(scan!==n.scan){m.clippingPlanes=scan?[plane]:base.planes;m.needsUpdate=true}
   const transparent=f.alpha<1||base.transparent
   if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true}
   m.opacity=base.opacity*f.alpha
  }
  n.scan=scan
 }
 function animateDOM(el,f){
  el.style.opacity=active?String(f.alpha):''
  el.style.visibility=f.alpha===0?'hidden':''
  el.style.clipPath=f.reveal<1?'inset('+((1-f.reveal)*100)+'% 0 0 0)':''
  el.style.transform=active?'translate(-50%, '+(-50-f.y*145)+'%) var(--card-plane,scale(var(--card-scale,1))) scale('+f.scale+') perspective(600px) rotateY('+f.angle*.32+'rad)':''
 }
 let dirty=true,lastDraw=-Infinity
 const resize=()=>{
  dirty=true
  const w=host.clientWidth,h=host.clientHeight
  if(!w||!h)return
  renderer.setSize(w,h)
  if(!custom){camera.aspect=w/h;camera.updateProjectionMatrix()}
 }
 const observer=new ResizeObserver(resize);observer.observe(host);resize()
 const center=new T.Vector3(),right=new T.Vector3(),clip=new T.Matrix4()
 function project(n,w,h){
  const pin=n.group,el=n.el
  center.setFromMatrixPosition(pin.matrixWorld).project(camera)
  el.hidden=!pin.visible||!root.visible||center.z>1||center.z< -1
  if(el.hidden){if(n.type==='video'&&!el.paused)el.pause();return}
  el.style.left=(1+center.x)*w/2+'px'
  el.style.top=(1-center.y)*h/2+'px'
  const fixed=settings[n.k].faceCamera===false
  el.classList.toggle('fixedPlane',fixed)
  if(!fixed){
   el.style.removeProperty('--card-plane')
   right.set(1,0,0).transformDirection(camera.matrixWorld).multiplyScalar(pin.matrixWorld.getMaxScaleOnAxis())
   right.add(new T.Vector3().setFromMatrixPosition(pin.matrixWorld)).project(camera)
   const projected=Math.abs(right.x-center.x)*w*.69
   const width=n.k==='card'?Math.min(w*.92,370,Math.max(145,projected)):Math.min(w*.95,Math.max(68,projected))
   el.style.setProperty('--card-scale',width/286);return
  }
  clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(pin.matrixWorld)
  const m=clip.elements
  if(m[15]<=0){el.hidden=true;return}
  const unit=1.38/(286*m[15])
  const axis=(i,s)=>[(m[i]-center.x*m[i+3])*w*s/2,
   -(m[i+1]-center.y*m[i+3])*h*s/2,0,m[i+3]*s]
  el.style.setProperty('--card-plane','matrix3d('+[...axis(0,unit),...axis(4,-unit),0,0,1,0,0,0,0,1].join(',')+')')
 }
 const q=new T.Quaternion(),camQ=new T.Quaternion()
 function render(){
  if(ar){
   const now=performance.now()
   if(!dirty&&started===null&&!active)return false
   if(now-lastDraw<30)return false
   lastDraw=now;dirty=false
  }
  if(started!==null){elapsed=performance.now()-started;if(elapsed>=duration())stop()}
  const moving=elapsed!==null||active
  active=elapsed!==null
  camera.getWorldQuaternion(camQ)
  const fallback=![...nodes.values()].some(n=>n.k!=='card'&&!n.failed&&settings[n.k].visible!==false)
  for(const n of nodes.values()){
   const p=settings[n.k]
   n.group.visible=p.visible!==false||(n.k==='card'&&fallback)
   if(!n.el&&p.faceCamera===true){
    root.getWorldQuaternion(q).invert().multiply(camQ)
    n.facing.quaternion.copy(n.group.quaternion).invert().multiply(q).multiply(n.group.quaternion)
   }else n.facing.quaternion.identity()
   if(moving){
    const f=sample(motionFor(settings,n.k,hasModel),elapsed??Infinity)
    if(n.el)animateDOM(n.el,f);else animate(n,f)
   }
  }
  renderer.render(scene,camera)
  const w=host.clientWidth,h=host.clientHeight
  for(const n of nodes.values())if(n.el)project(n,w,h)
  return true
 }
 function pose(matrix,projection,width,height){
  dirty=true;custom=true
  root.matrixAutoUpdate=false;root.matrix.copy(matrix);root.matrixWorldNeedsUpdate=true
  camera.projectionMatrix.copy(projection)
  const crop=Math.max(host.clientWidth/width,host.clientHeight/height)
  camera.projectionMatrix.elements[0]*=width*crop/host.clientWidth
  camera.projectionMatrix.elements[5]*=height*crop/host.clientHeight
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
 }
 function dispose(){disposed=true;for(const n of nodes.values())remove(n);card.removeAttribute('style');card.hidden=true;observer.disconnect();renderer.setAnimationLoop(null);disposeTree(scene);renderer.dispose();canvas.remove()}
 return {seek,play,stop,duration,scene,camera,renderer,root,groups,nodes,sync,content,render,pose,dispose,load,resize}
}

// Decompose a homography from four QR corners, using an estimated vertical FOV.
export function qrPose(loc,w,h){
 const f=h/(2*Math.tan(Math.PI/8))
 const [a,b,c,d]=['bottomLeftCorner','bottomRightCorner','topRightCorner','topLeftCorner'].map(k=>{
  const p=loc[k];return new T.Vector3((p.x-w/2)/f,(h/2-p.y)/f,-1)
 })
 const u=b.clone().sub(c),v=d.clone().sub(c),s=a.clone().sub(b).add(c).sub(d)
 const det=u.x*v.y-u.y*v.x
 if(Math.abs(det)<1e-7)return
 const g=(s.x*v.y-s.y*v.x)/det,j=(u.x*s.y-u.y*s.x)/det
 const x=b.multiplyScalar(1+g).sub(a),y=d.multiplyScalar(1+j).sub(a)
 const k=2/(x.length()+y.length())
 const origin=a.addScaledVector(x,.5).addScaledVector(y,.5).multiplyScalar(k)
 const z=new T.Vector3().crossVectors(x,y).normalize()
 x.normalize();y.crossVectors(z,x)
 return {matrix:new T.Matrix4().makeBasis(x,y,z).setPosition(origin),projection:new T.PerspectiveCamera(45,w/h,.01,1000).projectionMatrix}
}
