import * as T from 'three'
import {OrbitControls} from './lib/three/addons/controls/OrbitControls.js'
import {GLTFLoader} from './lib/three/addons/loaders/GLTFLoader.js'
export async function display(node,item,ar=false){
 const {scene:model}=await new GLTFLoader().loadAsync(item.model)
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.01,100)
 const box=new T.Box3().setFromObject(model),center=box.getCenter(new T.Vector3())
 const pivot=new T.Group()
 model.position.sub(center)
 pivot.add(model)
 pivot.scale.setScalar(2/box.getSize(new T.Vector3()).length())
 pivot.rotation.y=item.rotation*Math.PI/180
 scene.add(pivot,new T.HemisphereLight(0xfff8ea,0xc8d7ef,2.35))
 for(const [x,y,z,k] of [[4,6,3,3],[-4,2,-3,2]]){
  const lamp=new T.DirectionalLight(0xffffff,k);lamp.position.set(x,y,z);scene.add(lamp)
 }
 const render=new T.WebGLRenderer({antialias:true,alpha:true})
 render.setPixelRatio(Math.min(devicePixelRatio,2))
 render.toneMapping=T.ACESFilmicToneMapping
 node.append(render.domElement)
 const control=ar?null:new OrbitControls(camera,render.domElement)
 if(control){control.enablePan=false;control.minDistance=1.35;control.maxDistance=9;control.autoRotate=!matchMedia('(prefers-reduced-motion: reduce)').matches;control.autoRotateSpeed=.85;control.addEventListener('start',()=>control.autoRotate=false)}
 const resize=()=>{
  const w=node.clientWidth,h=node.clientHeight
  if(!w||!h)return
  render.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()
  if(camera.position.length()===0){camera.position.set(.54,.24,1).normalize().multiplyScalar((ar?3.1:3.55)/Math.min(1,w/h));camera.lookAt(0,0,0)}
 }
 resize();const observer=new ResizeObserver(resize);observer.observe(node)
 render.setAnimationLoop(()=>{control?.update();render.render(scene,camera)})
 return ()=>{observer.disconnect();render.setAnimationLoop(null);control?.dispose();model.traverse(n=>{
  n.geometry?.dispose()
  for(const m of [n.material].flat().filter(Boolean)){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose()}
 });render.dispose();render.domElement.remove()}
}
