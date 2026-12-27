import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {lake,petalRafts} from './lake.js'
import {distantHills} from './ridges.js'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {skyDome} from './horizon.js'
import {landscape} from './landscape.js'
import {V} from './geometry.js'
import {addPetalWind} from './petalWind.js'
import {clamp,places} from './geo.js'
import {createWalker} from './walk.js'
import {createAvatar} from './avatar.js'
import {createFace} from './face.js'
import {portraitPass} from './portrait.js'

export async function initWorld(canvas,terrain,vector,onTurn,onMove) {
  const mobile=matchMedia('(max-width:760px)').matches
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
  const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info')
  const slow=info&&/swiftshader|llvmpipe|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  renderer.setPixelRatio(Math.min(devicePixelRatio,slow?1:mobile?1.45:1.55))
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.0
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.14,12000)
  const controls=new OrbitControls(camera,canvas)
  controls.enableDamping=true;controls.dampingFactor=.12;controls.screenSpacePanning=false
  controls.minDistance=3.4;controls.maxDistance=4500;controls.maxPolarAngle=Math.PI*.493
  controls.zoomSpeed=1.05;controls.rotateSpeed=.6
  const loader=new T.TextureLoader()
  const [foliage,normals,sky,stoneMap,atlas,bark,normal,avatar,ridges]=await Promise.all([
    loader.loadAsync('./foliage.png'),loader.loadAsync('./water.jpg'),new HDRLoader().loadAsync('./sky.hdr'),loader.loadAsync('./stone.jpg'),
    loader.loadAsync('./yoshino.png'),loader.loadAsync('./sakura-diff.jpg'),loader.loadAsync('./sakura-normal.jpg'),
    createAvatar(()=>createFace().catch(e=>{console.warn("Unable to load head texture",e);return null})).catch(e=>{console.error(e);return null}),
    new T.FileLoader().setResponseType('arraybuffer').loadAsync('./data/ridges.bin')
  ])
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  atlas.colorSpace=bark.colorSpace=T.SRGBColorSpace
  atlas.anisotropy=mobile?2:4
  for(const texture of [bark,normal]){
    texture.anisotropy=4
    texture.wrapS=texture.wrapT=T.RepeatWrapping
  }
  foliage.colorSpace=T.SRGBColorSpace;foliage.anisotropy=4
  stoneMap.colorSpace=T.SRGBColorSpace;stoneMap.wrapS=stoneMap.wrapT=T.RepeatWrapping
  scene.add(skyDome(sky),distantHills(ridges))
  scene.fog=new T.FogExp2(0xe2e6e7,.00057)
  const sun=V(.91,1.23,-.65).normalize(),light=new T.DirectionalLight(0xffeed5,2.69)
  const hemi=new T.HemisphereLight(0xe7f1ff,0xe5d2c1,1.80)
  scene.add(light,light.target,hemi)
  light.castShadow=true;light.shadow.mapSize.setScalar(mobile?1024:2048)
  light.shadow.bias=-.00023;light.shadow.normalBias=.038;light.shadow.radius=2
  const water=lake(normals,mobile||slow,sun,terrain)
  scene.add(water)
  const {chunks,boats,walkway,extraPaths,fade,wind,updateTrees}=landscape(scene,terrain,vector,foliage,stoneMap,{atlas,bark,normal})
  scene.add(petalRafts(terrain,wind))
  const updatePetals=addPetalWind(scene,terrain,walkway,{mobile,slow,reduced})
  const walker=avatar&&createWalker({camera,canvas,scene,terrain,vector,walkway,avatar,extraPaths,onTurn,fade})
  const render=avatar?.head?portraitPass(renderer,avatar.root):(s,c)=>renderer.render(s,c)
  let walking=false
  const marker=new T.Group()
  const dot=new T.Mesh(new T.SphereGeometry(1,16,12),new T.MeshBasicMaterial({color:0x1784ff,depthTest:false}))
  const outline=new T.Mesh(new T.SphereGeometry(1.34,16,12),new T.MeshBasicMaterial({color:0xffffff,depthTest:false}))
  outline.renderOrder=10;dot.renderOrder=11;marker.add(outline,dot)
  const disc=new T.Mesh(new T.CircleGeometry(1,80),new T.MeshBasicMaterial({color:0x2377fb,depthTest:false,transparent:true,opacity:.22}))
  disc.rotation.x=-Math.PI/2;disc.renderOrder=5;marker.add(disc);marker.visible=false;scene.add(marker)
  let active=true,flight=null,dirty=true,anchor=V(1e5,0,0),range=0,index=0,dragged=false
  function size(){
    camera.aspect=innerWidth/innerHeight
    camera.fov=camera.aspect<1?59:43
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth,innerHeight,false)
    dirty=true
    if(!walking&&!dragged)focus(index,true)
  }
  function cancel(){
    flight=null;dragged=true;controls.enabled=true
    onMove()
  }
  controls.addEventListener('start',cancel)
  controls.addEventListener('change',()=>dirty=true)
  const fly=(eye,look,instant=false)=>{
    controls.enabled=true
    controls.autoRotate=false
    if(instant){camera.position.copy(eye);controls.target.copy(look);flight=null;controls.update()}
    else {
      const distance=controls.target.distanceTo(look)
      flight={from:camera.position.clone(),to:eye,start:performance.now(),p:controls.target.clone(),q:look,
        duration:distance>100?1750:900,lift:Math.min(640,distance*.32)}
    }
    dirty=true
  }
  function focus(i,instant=false) {
    index=i;dragged=false
    if(walking){walker.spawn(i);return}
    const p=places[i],look=V(...p.look),eye=V(...p.eye)
    const portrait=camera.aspect<.8
    const factor=clamp(.93/camera.aspect,1,1.85)
    camera.fov=camera.aspect<1?59:43
    if(portrait&&i===0){
      camera.fov=clamp(2*Math.atan(11.65/(27*camera.aspect))*180/Math.PI,62,99)
      eye.set(26.3,4.55,5.4)
      look.y=1.4
    }else if(i===6||i===7){
      // The narrow approaches have trees immediately behind the camera.
      // Keep the same eye position and open up the lens on a tall display.
      camera.fov=clamp(2*Math.atan(.355/camera.aspect)*180/Math.PI,camera.fov,94)
      if(portrait)look.y-=1.18
    }else if(portrait&&i===8){
      camera.fov=73
      eye.set(-12,14.4,59)
      look.set(-39,1.23,77)
    }else {
      eye.sub(look).multiplyScalar(factor).add(look)
      if(portrait)look.y-=eye.distanceTo(look)*.095
    }
    camera.updateProjectionMatrix()
    fly(eye,look,instant)
  }
  size()
  addEventListener('resize',size)
  const nudge=factor=>{
    if(walking){walker.zoomBy(factor);return}
    cancel()
    const a=controls.target,offset=camera.position.clone().sub(a)
    fly(offset.setLength(clamp(offset.length()*factor,controls.minDistance,controls.maxDistance)).add(a),a.clone())
  }
  function north() {
    if(walking){walker.north();return}
    cancel()
    const a=controls.target,offset=camera.position.clone().sub(a)
    const eye=V(0,offset.y,Math.hypot(offset.x,offset.z)).add(a)
    fly(eye,a.clone())
  }
  function locate(fix) {
    marker.visible=!!fix?.covered
    if(!marker.visible)return
    const {x,z,accuracy}=fix
    marker.position.set(x,Math.max(0,terrain.height(x,z))+2.9,z)
    disc.scale.setScalar(Math.min(accuracy,500))
    dirty=true
  }
  function visit(x,z,d=100) {
    const y=Math.max(0,terrain.height(x,z))
    fly(V(x,y+d*.84,z+d*.63),V(x,y+2,z));dragged=true
  }
  function prepare(){
    const a=walking?walker.position:controls.target,pos=camera.position,dist=pos.distanceTo(a)
    if(!walking) {
      a.x=clamp(a.x,-2720,2420);a.z=clamp(a.z,-760,1560);a.y=clamp(a.y,1,140)
      pos.y=Math.max(pos.y,1.1,terrain.height(pos.x,pos.z)+1.5)
      camera.lookAt(a)
      camera.near=Math.max(.12,dist*.0022)
      camera.updateProjectionMatrix()
      onTurn(Math.atan2(pos.x-a.x,pos.z-a.z)*180/Math.PI)
    }
    // The chase camera stays close to the visitor even at altitude. Use
    // clearance, not just the camera boom, to cover the ground in view.
    const altitude=walking&&walker.flying?walker.flight.altitude:0
    const radius=walking?clamp(17+altitude*1.12,17,mobile?92:165):clamp(dist*1.12,35,260)
    const updateShadow=a.distanceTo(anchor)>radius*.29||Math.abs(range-radius)>range*.55
    if(updateShadow){
      anchor.copy(a);range=radius
      light.target.position.copy(a);light.position.copy(a).addScaledVector(sun,range*2+125)
      Object.assign(light.shadow.camera,{left:-range,right:range,top:range,bottom:-range,near:.5,far:range*4+280})
      light.shadow.camera.updateProjectionMatrix()
      renderer.shadowMap.needsUpdate=true
    }
    const limit=walking?(mobile?740:1220)+Math.min(altitude*14,mobile?460:720):Math.max(1650,dist*3.2)
    for(const chunk of chunks){
      const d=chunk.geometry.boundingSphere.center.distanceTo(pos)
      chunk.visible=d<limit;chunk.castShadow=d<range*2+dist+140
    }
    updateTrees(camera)
    if(marker.visible){
      const k=marker.position.distanceTo(pos)*.009
      dot.scale.setScalar(k);outline.scale.setScalar(k)
    }
    scene.fog.density=.00052/(1+Math.max(dist,altitude)*.00082)
  }
  let last=0,shadowTime=0
  function draw(now) {
    requestAnimationFrame(draw)
    if(!active||document.hidden)return
    if(!dirty && !flight && now-last<(walking?(slow?65:mobile?31:15):slow?180:mobile?33:26))return
    if(flight) {
      const {from,to,start,p,q,duration,lift}=flight
      const t=clamp((now-start)/duration,0,1),s=t*t*(3-2*t)
      camera.position.lerpVectors(from,to,s);camera.position.y+=Math.sin(s*Math.PI)*lift
      controls.target.lerpVectors(p,q,s)
      if(t>=1)flight=null
      dirty=true
    }
    if(walking){
      walker.update(Math.min(.1,(now-last)/1000),now)
      if(!walker.closeup&&now-shadowTime>(mobile?72:38)){renderer.shadowMap.needsUpdate=true;shadowTime=now}
      dirty=true
    }else controls.update()
    if(dirty)prepare()
    const t=now*.001
    water.material.uniforms.time.value=t*.66
    wind.value=reduced?0:t
    updatePetals(t,camera)
    if(!walking&&!reduced&&now-shadowTime>110){
      renderer.shadowMap.needsUpdate=true;shadowTime=now
    }
    for(let i=0;i<boats.length;i++){
      const phase=t*(.81+(i%3)*.08)+i*3.4
      boats[i].position.y=Math.sin(phase)*.041+.016*Math.sin(phase*2.2)
      boats[i].rotation.x=Math.sin(phase*.81)*.012
      boats[i].rotation.z=Math.sin(phase*1.06-.34)*.004
    }
    render(scene,camera,t,walking&&walker.closeup)
    last=now;dirty=false
  }
  requestAnimationFrame(draw)
  function setWalking(next,i){
    if(next===walking)return
    flight=null;walking=next;controls.enabled=!walking;dirty=true;range=0
    walker?.show(next)
    if(next){
      if(walker.index!==i)walker.spawn(i)
    }else focus(i,true)
  }
  return {focus,visit,north,nudge,locate,setWalking,walker,extraPaths,setActive(v){active=v;dirty=true;if(!v)walker?.release()},get ready(){return !flight&&last>0}}
}
