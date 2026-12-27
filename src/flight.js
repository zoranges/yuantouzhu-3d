import {Box3} from 'three'
import {clamp} from './geo.js'
import {bridgeSurface} from './walkway.js'

// Model metres, matching the limits of makeWalkway. The top of the volume
// is measured from lake level, not from the ground under each frame.
export const limits={west:-2650,east:2120,north:-570,south:1510,top:190}
const ease=(v,target,rate,dt)=>v+(target-v)*(1-Math.exp(-rate*dt))
const curve=t=>t*t*(3-2*t)

// The walkable map describes feet and railings. Also read the separate,
// locally placed models for overhanging roofs, archways, towers and boats.
// Use the boxes once at construction, never traverse geometry per frame.
function airspace(terrain,walkway,scene) {
  const roofs=[]
  for(const obj of scene?.children??[]){
    if(!(obj.isGroup||obj.isMesh)||!obj.position.lengthSq()||obj.isInstancedMesh)continue
    const {min,max}=new Box3().setFromObject(obj,true)
    if(max.y-min.y<1.9||max.x-min.x>80||max.z-min.z>80)continue
    roofs.push({x0:min.x-.32,x1:max.x+.32,z0:min.z-.32,z1:max.z+.32,y:max.y})
  }
  const land=terrain.surface??terrain.height
  function floor(x,z){
    return Math.max(0,walkway.surface(x,z)??bridgeSurface(x,z)?.y??land(x,z))
  }
  function roof(x,z){
    let top=-Infinity
    for(const r of roofs)
      if(x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1)top=Math.max(top,r.y)
    return top
  }
  function blockedHeight(x,z){
    const level=floor(x,z)
    // Fallback for batched houses and trunks in the walk collision index.
    const obstacle=walkway.occupied(x,z,.32,true)?level+11:level
    return Math.max(obstacle,roof(x,z))
  }
  function landingY(x,z){
    const y=walkway.surface(x,z)
    if(y==null||roof(x,z)>y)return null
    // Test a small footprint as well as its centre. A sliver on a lake
    // bank, a rail or a step hanging over deep water cannot support a pose.
    for(const [dx,dz] of [[.32,0],[-.32,0],[0,.32],[0,-.32]]){
      const sample=walkway.surface(x+dx,z+dz)
      if(sample==null||Math.abs(sample-y)>.30)return null
    }
    return y
  }
  function findLanding(p){
    const center=landingY(p.x,p.z)
    if(center!=null)return {x:p.x,y:center,z:p.z}
    // Only divert locally. Over open water retain control instead of
    // silently teleporting the visitor back to a distant landmark.
    for(let r=.8;r<=18;r+=.8){
      const count=Math.ceil(r*5)
      for(let i=0;i<count;i++){
        const a=2*Math.PI*i/count+r,x=p.x+Math.sin(a)*r,z=p.z+Math.cos(a)*r
        const y=landingY(x,z)
        if(y==null)continue
        let clear=true
        for(let d=0;d<r;d+=.3){
          const height=blockedHeight(p.x+(x-p.x)*d/r,p.z+(z-p.z)*d/r)
          if(height+.65>p.y){clear=false;break}
        }
        if(clear&&y+.65<=p.y)return {x,y,z}
      }
    }
    return null
  }
  return {floor,blockedHeight,findLanding,roof}
}

// Position is shared with walking, the radar and the full map. The velocity
// integrator has no DOM or rendering dependencies and accepts analogue input.
export function createFlight(position,terrain,walkway,scene){
  const air=airspace(terrain,walkway,scene),p=position
  let vx=0,vz=0,vy=0,elapsed=0,fromY=0,toY=0,blend0=0,pad=null
  const state={phase:'ground',blend:0,speed:0,climb:0,bank:0,altitude:0}
  function stop(){
    vx=vz=vy=state.bank=state.speed=state.climb=0
  }
  function reset(){
    stop();pad=null
    state.blend=state.altitude=elapsed=0
    state.phase='ground'
  }
  function toggle(){
    if(state.phase==='ground'){
      if(air.roof(p.x,p.z)>p.y)return 'sheltered'
      fromY=p.y;toY=Math.min(limits.top,p.y+12)
      elapsed=0;blend0=0;state.phase='takeoff'
      return 'takeoff'
    }
    if(state.phase==='landing'){
      pad=null;stop()
      blend0=state.blend;elapsed=0;fromY=p.y
      toY=Math.max(p.y,air.floor(p.x,p.z)+3.5)
      state.phase='takeoff'
      return 'resume'
    }
    pad=air.findLanding(p)
    if(!pad)return 'no-site'
    pad.startX=p.x;pad.startZ=p.z
    pad.duration=Math.hypot(p.x-pad.x,p.z-pad.z)/4
    stop();elapsed=0;state.phase='landing'
    blend0=state.blend;fromY=p.y
    return p.x===pad.x&&p.z===pad.z?'landing':'diverted'
  }
  function cruise(dt,dx,dz,rise,fast){
    const mag=Math.hypot(dx,dz)
    const rate=mag>.065?(fast?18:9)/Math.max(1,mag):0
    const accel=rate?5.1:8
    const nx=ease(vx,dx*rate,accel,dt),nz=ease(vz,dz*rate,accel,dt)
    const turn=(vx*nz-vz*nx)/Math.max(.001,dt*Math.hypot(vx,vz))
    state.bank=ease(state.bank,clamp(.034*turn,-.48,.48),6.8,dt)
    vx=nx;vz=nz
    const speed=Math.hypot(vx,vz)
    const x=clamp(p.x+vx*dt,limits.west,limits.east)
    const z=clamp(p.z+vz*dt,limits.north,limits.south)
    if(x===limits.west||x===limits.east)vx=0
    if(z===limits.north||z===limits.south)vz=0
    // Scan ahead by time to anticipate rising hills and eaves. If there is
    // too little room to climb, brake at the obstruction until we clear it.
    let safe=air.blockedHeight(p.x,p.z)+1.8
    const reach=Math.min(24,speed*1.1)
    for(let d=.45;d<=reach;d+=.65){
      const level=air.blockedHeight(p.x+vx*d/speed,p.z+vz*d/speed)
      safe=Math.max(safe,level+1.8-d*.14)
    }
    const desired=rise*(fast?11:6.8)
    const lift=Math.max(desired,Math.min(13,(safe-p.y)*3.5))
    vy=ease(vy,Math.min(lift,(limits.top-p.y)*3),rise?6:8,dt)
    p.y=clamp(p.y+vy*dt,Math.min(p.y,air.blockedHeight(p.x,p.z)+1.3),limits.top)
    const steps=Math.max(1,Math.ceil(Math.hypot(x-p.x,z-p.z)/.3))
    const sx=(x-p.x)/steps,sz=(z-p.z)/steps
    for(let i=0;i<steps;i++){
      if(air.blockedHeight(p.x+sx,p.z+sz)+1.1>p.y)break
      p.x+=sx;p.z+=sz
    }
    p.x=clamp(p.x,limits.west,limits.east)
    p.z=clamp(p.z,limits.north,limits.south)
  }
  function update(dt,{dx=0,dz=0,rise=0,fast=false}={}){
    if(state.phase==='ground'||dt<=0)return
    dt=Math.min(.1,dt)
    elapsed+=dt
    const x=p.x,y=p.y,z=p.z
    if(state.phase==='takeoff'){
      const t=clamp(elapsed/(toY-fromY>4?1.75:.65),0,1)
      p.y=fromY+(toY-fromY)*curve(t)
      state.blend=blend0+(1-blend0)*curve(Math.min(1,t*1.7))
      if(t>=1)state.phase='cruise'
    }else if(state.phase==='landing'){
      if(elapsed<pad.duration){
        const t=curve(elapsed/pad.duration)
        p.x=pad.startX+(pad.x-pad.startX)*t
        p.z=pad.startZ+(pad.z-pad.startZ)*t
      }else{
        p.x=pad.x;p.z=pad.z
        const t=clamp((elapsed-pad.duration)/Math.max(.65,(fromY-pad.y)/9+1),0,1)
        p.y=fromY+(pad.y-fromY)*curve(t)
        state.blend=blend0*curve(clamp((p.y-pad.y)/Math.max(.001,Math.min(2.6,fromY-pad.y)),0,1))
        if(t===1){
          p.y=pad.y;reset();return
        }
      }
    }else cruise(dt,dx,dz,rise,fast)
    state.speed=Math.hypot(p.x-x,p.z-z)/dt
    state.climb=(p.y-y)/dt
    state.altitude=Math.max(0,p.y-air.floor(p.x,p.z))
  }
  return {state,reset,toggle,stop,update,cameraFloor:air.blockedHeight,
    get active(){return state.phase!=='ground'}}
}
