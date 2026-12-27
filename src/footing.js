import {MathUtils,Quaternion,Vector3} from 'three'
import {bridgeSurface} from './walkway.js'

const v=()=>new Vector3(),q=()=>new Quaternion()
const cs=Math.cos(1.357),sn=Math.sin(1.357)
const {smoothstep,clamp}=MathUtils

// Surface sampled by the ankle and ball of each foot. Use the walker ramp
// over the short stone nosings so that the knees do not pop at each edge.
const surface=(p,fallback)=>bridgeSurface(p.x,p.z)?.y??fallback

export function bridgeFooting(root,scene){
  const pelvis=scene.getObjectByName('Bip01')
  const legs=['L','R'].map(side=>{
    const joint=n=>scene.getObjectByName('Bip01_'+side+'_'+n)
    const thigh=joint('Thigh'),shin=joint('Calf'),ankle=joint('Foot'),toe=joint('Toe0')
    return {thigh,shin,ankle,toe,joints:[thigh,shin,ankle].map(node=>({node,original:q()}))}
  })
  let active=false,startY=0
  function restore(){
    if(!active)return
    for(const leg of legs)for(const j of leg.joints)j.node.quaternion.copy(j.original)
    pelvis.position.y=startY
    active=false
  }
  const a=v(),b=v(),c=v(),d=v(),along=v(),pole=v(),next=v(),dest=v(),tmp=v(),axis=v()
  const parent=q(),before=q(),delta=q(),ankleQ=q()
  function rotate(node,from,to){
    node.parent.getWorldQuaternion(parent).invert()
    node.getWorldQuaternion(before)
    delta.setFromUnitVectors(from.normalize(),to.normalize())
    node.quaternion.copy(parent).multiply(delta).multiply(before)
  }
  function apply(){
    const p=root.position
    if(Math.abs(p.x)>4.2||Math.abs(p.z)>10)return
    const deck=bridgeSurface(p.x,p.z)
    if(!deck||deck.rail||Math.abs(deck.y-p.y)>.24)return
    const s=Math.abs(p.x*cs-p.z*sn)
    const slope=smoothstep(s,.3,5.4)*(1-smoothstep(s,8.5,9.6))
    if(!slope)return
    startY=pelvis.position.y
    const drop=.095*slope
    pelvis.position.y-=drop/scene.scale.y
    active=true
    for(const {thigh,shin,ankle,toe,joints} of legs){
      for(const j of joints)j.original.copy(j.node.quaternion)
      thigh.getWorldPosition(a);shin.getWorldPosition(b)
      ankle.getWorldPosition(c);toe.getWorldPosition(d)
      ankle.getWorldQuaternion(ankleQ)
      const level=Math.max(surface(c,deck.y),surface(d,deck.y))
      dest.copy(c)
      dest.y+=drop+clamp(level-p.y,-.19,.24)*smoothstep(slope,0,.12)
      // Law of cosines for a two-bone chain. Fix the ankle orientation
      // after solving the knee, preserving toe roll from the original clip.
      const upper=a.distanceTo(b),lower=b.distanceTo(c)
      along.subVectors(dest,a)
      const length=clamp(along.length(),.22,upper+lower-.00005)
      along.normalize()
      dest.copy(a).addScaledVector(along,length)
      pole.set(0,0,-1).applyQuaternion(root.quaternion)
      pole.addScaledVector(along,-pole.dot(along)).normalize()
      const height=(upper*upper-lower*lower+length*length)/(2*length)
      next.copy(a).addScaledVector(along,height).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-height*height)))
      rotate(thigh,tmp.subVectors(b,a),axis.subVectors(next,a))
      ankle.getWorldPosition(c)
      rotate(shin,tmp.subVectors(c,next),axis.subVectors(dest,next))
      ankle.quaternion.copy(shin.getWorldQuaternion(parent).invert()).multiply(ankleQ)
    }
  }
  return {apply,restore}
}
