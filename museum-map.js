import * as T from 'three'
import {OrbitControls} from './lib/three/addons/controls/OrbitControls.js'
import {GLTFLoader} from './lib/three/addons/loaders/GLTFLoader.js'

const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)
const icon=x=>x.spotify&&!x.model?'♫':x.model?'◇':'i'
export async function museumMap(host,{onPlace,selected,items}){
 host.classList.add('museumMap')
 host.innerHTML=`<div class="mapView"><div class="pins"></div>
 <div class="mapModes"><button data-view="3d">3D</button><button data-view="plan">Üstten</button></div>
 <div class="zoomTools"><button data-op="in" aria-label="Yakınlaştır">+</button><button data-op="out" aria-label="Uzaklaştır">−</button><button data-op="fit" aria-label="Haritayı ortala" title="Haritayı ortala">⌖</button></div>
 <div class="mapPreview" hidden><button class="dismiss" aria-label="Kapat">×</button><small></small><b></b><div><button class="prev" aria-label="Önceki içerik">‹</button><span></span><button class="next" aria-label="Sonraki içerik">›</button><a>İçeriği aç ↗</a></div></div>
 </div><div class="mapFoot"><span role="status">Harita hazırlanıyor…</span><span class="mapCount"></span></div>`
 const $=s=>host.querySelector(s),area=$('.mapView'),pins=$('.pins'),status=$('.mapFoot span'),popup=$('.mapPreview')
 const {scene:model}=await new GLTFLoader().loadAsync(new URL('models/muze-harita.glb',import.meta.url).href)
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-5,5,5,-5,.01,100)
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
 const canvas=renderer.domElement
 canvas.setAttribute('aria-label','Müze kat planı')
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));area.prepend(canvas)
 model.updateMatrixWorld(true)
 const bounds=new T.Box3().setFromObject(model),center=bounds.getCenter(new T.Vector3())
 center.y=.12
 const palette=['#edf2fc','#284985','#e3bc81','#869fc5']
 model.traverse(n=>{
  if(!n.isMesh)return
  const geo=n.geometry.index?n.geometry.toNonIndexed():n.geometry
  geo.computeVertexNormals()
  n.geometry=geo
  const a=geo.attributes.position,normal=geo.attributes.normal,colors=[],v=new T.Vector3()
  for(let i=0;i<a.count;i+=3){
   const y=v.fromBufferAttribute(a,i).applyMatrix4(n.matrixWorld).y
   const flat=Math.abs(normal.getY(i))>.94
   const c=new T.Color(palette[flat?(y<.025?0:y>.98?1:2):3])
   for(let j=0;j<3;j++)colors.push(c.r,c.g,c.b)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  n.material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const edges=new T.LineSegments(new T.EdgesGeometry(geo,24),new T.LineBasicMaterial({color:0x172f61,transparent:true,opacity:.45}))
  n.add(edges)
 })
 model.scale.y*=.42
 scene.add(model,new T.HemisphereLight(0xffffff,0xc4dfdf,2.15))
 const sun=new T.DirectionalLight(0xfffaf2,1.85);sun.position.set(2,8,5);scene.add(sun)
 const controls=new OrbitControls(camera,canvas)
 controls.minZoom=.65;controls.maxZoom=7;controls.maxPolarAngle=1.16
 controls.minPolarAngle=.001;controls.screenSpacePanning=true;controls.zoomToCursor=true
 let mode=onPlace?'plan':'3d',list=items,active=selected,w=0,h=0,down=null,frame=0,placed=[]
 const ray=new T.Raycaster()
 const project=p=>new T.Vector3(p.x,.01,p.z).project(camera)
 const close=()=>popup.hidden=true
 function preview(group,index){
  const x=group[index];popup.hidden=false
  popup.querySelector('b').textContent=x.title
  popup.querySelector('small').textContent=[x.room,x.model?'3D eser':x.spotify?'Podcast':'Bilgi'].filter(Boolean).join('  ·  ')
  popup.querySelector('a').href='./?id='+encodeURIComponent(x.id)
  for(const n of popup.querySelectorAll('.prev,.next,span'))n.hidden=group.length<2
  popup.querySelector('span').textContent=(index+1)+' / '+group.length
  $('.prev').onclick=()=>preview(group,(index+group.length-1)%group.length)
  $('.next').onclick=()=>preview(group,(index+1)%group.length)
 }
 $('.dismiss').onclick=close
 function markers(){
  const groups=[]
  for(const x of placed){
   const p=project(x.point),left=(1+p.x)*w/2,top=(1-p.y)*h/2
   if(left<0||left>w||top<0||top>h)continue
   const nearby=groups.find(g=>Math.hypot(g.left-left,g.top-top)<40)
   if(nearby)nearby.items.push(x)
   else groups.push({left,top,items:[x]})
  }
  const frag=document.createDocumentFragment()
  for(const g of groups){
   const group=g.items,x=group[0],b=document.createElement('button')
   const multiple=group.length>1
   b.className='mapPin'+(group.some(y=>y.id===active)?' current':'')+(multiple?' cluster':'')
   b.textContent=multiple?group.length:icon(x)
   b.title=multiple?group.length+' içerik':x.title
   b.setAttribute('aria-label',b.title)
   b.style.left=g.left+'px';b.style.top=g.top+'px'
   b.onclick=()=>preview(group,0)
   if(onPlace)b.disabled=true
   frag.append(b)
  }
  pins.replaceChildren(frag)
 }
 function draw(){
  frame=0
  if(!w||!h)return
  renderer.render(scene,camera);markers()
 }
 function request(){if(!frame)frame=requestAnimationFrame(draw)}
 controls.addEventListener('change',request)
 function fit(){
  const plan=mode==='plan'
  controls.enableRotate=!plan
  controls.mouseButtons.LEFT=plan?T.MOUSE.PAN:T.MOUSE.ROTATE
  controls.touches.ONE=plan?T.TOUCH.PAN:T.TOUCH.ROTATE
  camera.position.copy(center).add(plan?new T.Vector3(0,12,.015):new T.Vector3(5,11,7.8))
  controls.target.copy(center);camera.zoom=1;camera.lookAt(center);camera.updateMatrixWorld()
  const screen=new T.Box3().setFromObject(model).applyMatrix4(camera.matrixWorldInverse)
  const size=screen.getSize(new T.Vector3())
  const unit=Math.max(size.x/(w*.87),size.y/(h*.86))
  camera.left=-w*unit/2;camera.right=-camera.left;camera.top=h*unit/2;camera.bottom=-camera.top
  camera.updateProjectionMatrix();controls.update();request()
  for(const button of host.querySelectorAll('[data-view]'))button.setAttribute('aria-pressed',button.dataset.view===mode)
 }
 function resize(){
  if(!area.clientWidth||!area.clientHeight)return
  w=area.clientWidth;h=area.clientHeight;renderer.setSize(w,h);fit()
 }
 const observer=new ResizeObserver(resize);observer.observe(area);resize()
 for(const button of host.querySelectorAll('[data-view]'))button.onclick=()=>{mode=button.dataset.view;fit()}
 $('[data-op=fit]').onclick=fit
 for(const op of ['in','out'])$('[data-op='+op+']').onclick=()=>{
  camera.zoom=T.MathUtils.clamp(camera.zoom*(op==='in'?1.35:1/1.35),controls.minZoom,controls.maxZoom)
  camera.updateProjectionMatrix();request()
 }
 canvas.addEventListener('pointerdown',e=>{down=e.isPrimary&&e.button===0?[e.clientX,e.clientY]:null})
 canvas.addEventListener('pointercancel',()=>down=null)
 canvas.addEventListener('pointerup',e=>{
  if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return
  down=null;close()
  if(!onPlace)return
  const rect=canvas.getBoundingClientRect()
  ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera)
  const hit=ray.intersectObject(model,true).find(result=>result.object.isMesh)?.point
  if(!hit){
   status.textContent='Plan sınırları içinde bir yer seçin.';return
  }
  onPlace({x:+hit.x.toFixed(5),z:+hit.z.toFixed(5)})
 })
 function update(next,id){
  list=next;active=id;close()
  placed=list.filter(x=>valid(x.point)).sort((a,b)=>Number(b.id===id)-Number(a.id===id))
  $('.mapCount').textContent=placed.length?placed.length+' içerik':''
  status.textContent=onPlace?'Konumu belirlemek için plana tıklayın.':placed.length?'İçeriği görmek için bir işaret seçin.':'Henüz işaretlenmiş bir içerik yok.'
  request()
 }
 update(items,selected)
 return {update,resize,reset:()=>{mode='plan';resize()}}
}
