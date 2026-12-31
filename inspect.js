import * as T from 'three'
import {OrbitControls} from './lib/three/addons/controls/OrbitControls.js'

// Reuse the loaded mesh and WebGL context, without requesting a second GLB.
export function inspect(view,item,models){
 const {root,renderer,scene}=view,canvas=renderer.domElement
 const panel=document.querySelector('#viewer')
 const camera=new T.PerspectiveCamera(38,1,.01,100)
 renderer.setAnimationLoop(null)
 root.matrix.identity();root.matrixWorldNeedsUpdate=true
 for(const n of view.nodes.values()){
  n.group.visible=false
  if(n.el){n.el.hidden=true;n.el.pause?.()}
 }
 // More contrast for fine features on pale museum models.
 renderer.toneMappingExposure=.82
 renderer.setPixelRatio(Math.min(devicePixelRatio,2))
 const orbit=new OrbitControls(camera,canvas)
 orbit.enablePan=false;orbit.enableDamping=true;orbit.dampingFactor=.13
 let index=0,distance=3,dirty=true
 function reset(){
  const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight)
  camera.aspect=aspect;camera.updateProjectionMatrix()
  const size=new T.Box3().setFromObject(models[index].group,true).getSize(new T.Vector3())
  const extent=Math.max(size.y,size.x/aspect)
  distance=Math.max(1.45,extent/(1.62*Math.tan(camera.fov*Math.PI/360))+size.z/2)
  orbit.minDistance=.75;orbit.maxDistance=distance*2.5
  camera.position.set(0,0,distance);orbit.target.set(0,0,0)
  orbit.update();dirty=true
 }
 function select(i){
  models[index].group.visible=false
  index=i
  const n=models[i]
  panel.querySelector('strong').textContent=n.k==='model'?item.title:item.spatial[n.k].title
  n.group.visible=true;n.group.position.set(0,0,0);n.group.scale.setScalar(1)
  n.facing.quaternion.identity()
  n.pivot.visible=true;n.pivot.scale.setScalar(1);n.pivot.position.set(0,0,0);n.pivot.rotation.set(0,0,0)
  for(const [m,base] of n.materials){
   m.opacity=base.opacity;m.transparent=base.transparent;m.clippingPlanes=base.planes;m.needsUpdate=true
  }
  reset()
 }
 panel.hidden=false
 const next=panel.querySelector('#nextMesh')
 next.hidden=models.length<2
 next.onclick=()=>select((index+1)%models.length)
 panel.querySelector('#resetMesh').onclick=reset
 select(0)
 const observer=new ResizeObserver(reset);observer.observe(canvas)
 renderer.setAnimationLoop(()=>{
  const changed=orbit.update()
  if(changed||dirty){renderer.render(scene,camera);dirty=false}
 })
 return ()=>{
  renderer.setAnimationLoop(null);observer.disconnect();orbit.dispose()
  panel.hidden=true;next.onclick=null;panel.querySelector('#resetMesh').onclick=null
 }
}
