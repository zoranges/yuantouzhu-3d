// In-engine walking and jetpack cinematography. Motion is sampled at fixed 1/24 s intervals.
import * as T from 'three'
import {readTerrain,places} from '/src/geo.js'
import {bridgeSurface} from '/src/walkway.js'
import {initWorld} from '/src/world.js'
import {footShadow} from '/src/walk.js'
const log=m=>{document.querySelector('pre').innerText=m;return fetch('/log?m='+encodeURIComponent(m))}
const args=new URLSearchParams(location.search.replaceAll(';','&')), fps=24, W=Number(args.get('w')||1920), H=W*9/16
const V=(...p)=>new T.Vector3(...p)
const lerp=T.MathUtils.lerp, clip=(x,a=0,b=1)=>T.MathUtils.clamp(x,a,b)
const ease=(a,b,t)=>T.MathUtils.smoothstep(t,a,b)
const glide=(x,k=.25)=>x*(1-k)+k*x*x*(3-2*x)
const bez=(p,q,r,s)=>new T.CubicBezierCurve3(...[p,q,r,s].map(a=>V(...a)))
const canvas=document.querySelector('canvas')
const pond=bez([61,41,-26],[47,54,-37],[17,61,-58],[-4,68,-67])
const bay=bez([-209,2.2,114],[-173,2.5,90],[-170,16,108],[-137,26,60])
const flowers=bez([650,18,133],[713,24,92],[740,34,136],[770,37,56])
const port=bez([-24,2.35,-191],[29,2.93,-179],[55,6.65,-174],[121,13,-183])
const compare=args.has('match')
const island=bez([-1978,115,1472],[-2060,93,1326],[-2200,84,1380],compare?[-2290,83,1250]:[-2272,89,1278])
const south=Math.PI/2+1.357
const deckPoint=d=>{
 const x=-Math.cos(1.357)*d,z=Math.sin(1.357)*d
 return V(x,bridgeSurface(x,z).y,z)
}
const move={
  // Walk onto the bridge, ease into a stop, ignite and lift past the canopy.
  lift:{secs:15,light:[-7,7,28,64],at(t){
    const sec=15*t,foot=Math.min(6.55,sec),u=clip((sec-6.65)/8.35)
    const d=-8.61+1.4*(foot-Math.max(0,foot-5.75)**2/1.6)
    const travel=66*Math.pow(clip((u-.09)/.91),2.02)
    const p=deckPoint(d)
    p.x+=-.217*travel+.0024*travel*travel
    p.z+=travel
    p.y+=.21*ease(0,.18,u)+8.6*ease(.04,.57,u)+5.3*ease(.27,1.12,u)
    return p
  },chase(t){
    const sec=15*t,w=ease(.1,6.7,sec),a=ease(7.1,14.7,sec)
    return [3.52+.49*w+1.87*a,.002+.152*w+.298*a,-.24+.31*w-.28*a,.38+.11*w+.32*a,54-3*w-5*a,ease(6.53,7.82,sec)]
  }},
  lagoon:{secs:6,light:[-41,8,40,146],eye:t=>pond.getPoint(t),
    aim:t=>V(-34-20*t,1+4*t,37+18*t),fov:t=>52-8*t,roll:t=>-.035*Math.sin(t*Math.PI)},
  beacon:{secs:6,light:[-137,5,93,86],eye:t=>bay.getPoint(t),
   aim:t=>V(-130-5*t,8-3*t,90-6*t*t),fov:t=>53-2*t,roll:t=>-.081*Math.sin(t*Math.PI)},
  bloom:{secs:9,light:[728,20,101,117],at:t=>flowers.getPoint(t),
   chase:t=>[5.8-.95*t,.20+.21*t,-.16+(compare?.60:.40)*t, .84-.18*t,51-6*t,1]},
  harbor:{secs:6,light:[73,5,-143,135],eye:t=>port.getPoint(t),aim:t=>V(48+t*45,4.8-1.1*t,-135-18*t),fov:t=>53-4*t,roll:t=>.073*Math.sin(t*Math.PI)},
  islands:{secs:8,light:[-2257,32,1194,315],at:t=>island.getPoint(t),
   chase:t=>[6.65-1.82*t,.304+.19*t,.11-.56*t,.96-.52*t,44+3*t,1]},
  // Approach from the lake, yaw towards the path, coast down and walk off.
  home:{secs:12,light:[9,4,0,80],at(t){
    const sec=t*12,u=Math.max(0,1-sec/6.58),x=39*u**2.14
    const w=Math.max(0,sec-6.9),d=1.34*(w<.7?w*w/1.4:w-.35)
    const p=deckPoint(d)
    p.x+=x;p.z+=x*(.30-.002*x)
    p.y+=2.3*ease(0,.31,u)+1.2*ease(.15,.88,u)+12.3*ease(.59,1,u)
    return p
  },chase(t){
    const a=ease(.24,.81,t),pull=ease(.565,1,t)
    return [5.35-1.26*a+21*pull,.34-.32*a,-.235+.30*a,.47*(1-a),47-6*a,1-ease(.402,.548,t)]
  }}
}
if(args.has('views')){
 move.front={light:[0,4,0,50],eye:()=>V(20.8,2.42,8.6),aim:()=>V(0,2.34,0),fov:()=>45,roll:()=>0}
 move.side={light:[0,4,0,56],eye:()=>V(15.7,2.14,-1.68),aim:()=>V(0,1.78,1),fov:()=>46,roll:()=>0}
 for(const [i,p] of places.entries()){
  const [x,y,z]=p.look
  move['p'+i]={light:[x,y,z,[56,72,92,126,115,325,34,34,66][i]],eye:()=>V(...p.eye),aim:()=>V(...p.look),fov:()=>43,roll:()=>0}
 }
}
function flightFrame(name,t){
 const m=move[name]
 if(m.eye)return {eye:m.eye(t),focus:m.aim(t),fov:m.fov(t),roll:m.roll(t)}
 const p=m.at(t), velocity=m.at(t+.001).sub(m.at(t-.001)).multiplyScalar(.5e3/m.secs)
 const heading=u=>{const dv=m.at(u+.002).sub(m.at(u-.002));return Math.atan2(-dv.x,-dv.z)}
 const tt=name==='home'?Math.min(.46,t):t
 const flightHeading=name==='lift'&&t<.54?south:heading(tt)
 const yaw=name==='home'?lerp(flightHeading,south,ease(.393,.565,t)):flightHeading
 const change=name==='lift'&&t<.57?0:heading(tt+.035)-heading(tt-.035)
 const speed=Math.hypot(velocity.x,velocity.z)
 const bank=clip(-Math.atan2(Math.sin(change),Math.cos(change))/.07/m.secs*Math.min(speed/10,1.35),-.46,.46)
 const [distance,pitch,orbit,offset,fov,weight]=m.chase(t)
 const a=(name==='home'?flightHeading:yaw)+orbit, v=V(Math.sin(a),0,Math.cos(a)),right=V(Math.cos(a),0,-Math.sin(a))
 const focus=p.clone().addScaledVector(right,offset)
 focus.y+=.97+.093*distance
 if(name==='home'){
   const pull=ease(.59,.98,t)
   focus.lerp(V(-.2,2.65,0),pull)
 }
 const eye=focus.clone().addScaledVector(v,Math.cos(pitch)*distance)
 eye.y+=Math.sin(pitch)*distance
 return {p,yaw,eye,focus,fov,roll:bank*.138,pose:{speed,bank,blend:weight,climb:clip(velocity.y,-3.8,3.8)}}
}
async function main(){
 const terrain=readTerrain(await (await fetch('/data/relief.bin')).arrayBuffer())
 const vector=await (await fetch('/data/park.json')).json()
 const {renderer,scene,camera,chunks,boats,wind,updateTrees,updatePetals,sun,light,water,avatar,gl,info,fade}=await initWorld(canvas,terrain,vector)
 await Promise.all(['/bridge/patina.jpg','/trails/slabs.jpg','/trails/grass.jpg','/trails/flagstones.jpg'].map(url=>fetch(url).then(r=>r.arrayBuffer())))
 await new Promise(resolve=>setTimeout(resolve,300))
 await log(info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'WebGL')
 const shadow=footShadow(),root=avatar.root
 if(!args.has("draft"))light.shadow.mapSize.setScalar(4096)
 scene.traverse(o=>{if(!args.has('views')&&o.geometry?.type==='PlaneGeometry'&&o.material?.map?.isCanvasTexture)o.visible=false})
 scene.add(root,shadow)
 renderer.setPixelRatio(1);renderer.setSize(W,H,false);camera.aspect=W/H
 fade.value=args.has('views')?0:1
 function prepare(name) {
   const m=move[name],[x,y,z,r]=m.light
   light.target.position.set(x,y,z)
   light.position.copy(light.target.position).addScaledVector(sun,r*2+125)
   Object.assign(light.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:.5,far:r*4+280})
   light.shadow.camera.updateProjectionMatrix()
   renderer.shadowMap.needsUpdate=true
   root.visible=!!m.at
   if(name==='lift'){
     root.position.copy(m.at(0));root.rotation.y=south
     for(let i=0;i<12;i++)avatar.update(1/fps,1.4)
   }
   shadow.visible=false
   for(const chunk of chunks){
     const d=chunk.geometry.boundingSphere.center.distanceTo(light.target.position)
     chunk.visible=d<(name==='islands'?3300:1880)
     chunk.castShadow=d<r*2+205
   }
 }
 function frame(name,u){
    const t=['lift','home'].includes(name)?u:glide(u,.21),time=12+u*(move[name].secs??6)
    const {p,yaw,eye,focus,fov,pose,roll}=flightFrame(name,t)
    if(p){
      root.position.copy(p);root.rotation.y=yaw
      const walking=(name==='lift'&&t<.44)||(name==='home'&&t>.57)
      avatar.update(1/fps,walking?pose.speed:0,walking?undefined:pose)
      const ground=bridgeSurface(p.x,p.z)
      shadow.visible=!!ground&&!ground.rail&&Math.abs(p.y-ground.y)<.75
      if(shadow.visible){
        shadow.position.set(p.x,ground.y+.028,p.z)
        const ax=bridgeSurface(p.x+.12,p.z).y-bridgeSurface(p.x-.12,p.z).y
        const az=bridgeSurface(p.x,p.z+.12).y-bridgeSurface(p.x,p.z-.12).y
        shadow.quaternion.setFromUnitVectors(V(0,0,1),V(-ax,.24,-az).normalize())
        shadow.material.opacity=1-clip((p.y-ground.y)/.75)
      }
    }
    camera.position.copy(eye);camera.lookAt(focus);camera.rotateZ(roll)
    camera.fov=fov;camera.near=.18;camera.updateProjectionMatrix();camera.updateMatrixWorld()
    scene.fog.density=name==='islands'?.00046:.00059
    updateTrees(camera);water.material.uniforms.time.value=time*.68
    wind.value=time;updatePetals(time,camera)
    for(let i=0;i<boats.length;i++){
      const a=time*(.81+(i%3)*.08)+i*3.4
      boats[i].position.y=Math.sin(a)*.041+.016*Math.sin(a*2.2)
      boats[i].rotation.x=Math.sin(a*.81)*.012
      boats[i].rotation.z=Math.sin(a*1.06-.34)*.004
    }
    renderer.shadowMap.needsUpdate=true
    renderer.render(scene,camera)
 }
 const draft=args.has('draft')
 for(const name of (args.get('shots')?.split(',')||Object.keys(move))){
   const count=draft?Number(args.get('draft')||7):move[name].secs*fps
   prepare(name)
   for(let i=0;i<count;i++){
     const u=count===1?.5:i/(count-1)
     frame(name,u)
     const img=await new Promise(r=>canvas.toBlob(r,'image/jpeg',draft?.94:.976))
     const slug=(args.get('prefix')||'')+name
     const res=await fetch('/frames?name='+slug+'&idx='+i+'&total='+(draft?0:count)+'&fps='+fps,{method:'POST',body:img})
     if(!res.ok)throw new Error('frame '+i+' failed')
     if(!draft&&args.has('idle'))await new Promise(r=>setTimeout(r,+args.get('idle')))
   }
   await log('done '+name)
 }
 renderer.dispose()
 document.title='Done'
}
main().catch(e=>log(e.stack))


