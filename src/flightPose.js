import {MathUtils, Quaternion, Vector3} from 'three'

const {clamp,lerp,smoothstep} = MathUtils
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1)

// Build in the unscaled, +Z-facing Rocketbox bind frame. The public avatar
// faces -Z after its fixed half turn. Positive bank lowers the right wing.
export function flightPose(scene) {
  const joints=[],byNode=new Map()
  function joint(name){
    const node=scene.getObjectByName('Bip01'+(name?'_'+name:''))
    const item={
      node,parent:byNode.get(node.parent),bind:node.getWorldQuaternion(new Quaternion()),
      rest:node.position.clone(),pose:new Quaternion(),local:new Quaternion(),
      before:node.quaternion.clone(),offset:node.position.clone()
    }
    byNode.set(node,item)
    joints.push(item)
    return item
  }
  const hips=joint(''),pelvis=joint('Pelvis'),spine=joint('Spine'),mid=joint('Spine1')
  const chest=joint('Spine2'),neck=joint('Neck'),head=joint('Head')
  const sides=[1,-1].map(s=>{
    const bone=n=>joint((s===1?'L_':'R_')+n)
    const shoulder=bone('Clavicle'),arm=bone('UpperArm'),elbow=bone('Forearm'),hand=bone('Hand')
    const fingers=[]
    for(let n=0;n<5;n++){
      const finger=bone('Finger'+n),middle=bone('Finger'+n+'1'),tip=bone('Finger'+n+'2')
      fingers.push({finger,middle,tip})
    }
    const thigh=bone('Thigh'),knee=bone('Calf'),ankle=bone('Foot'),toe=bone('Toe0')
    return {s,shoulder,arm,elbow,hand,fingers,thigh,knee,ankle,toe}
  })
  const temp=new Quaternion(),roll=new Quaternion(),body=new Quaternion(),swing=new Quaternion()
  const direction=new Vector3(),axis=new Vector3()
  // pose is the desired absolute joint orientation in the bind frame.
  function tilt(joint,radians){
    joint.pose.copy(roll).multiply(temp.setFromAxisAngle(X,radians)).multiply(joint.bind)
  }
  function aim(joint,x,y,z){
    axis.copy(X).applyQuaternion(joint.bind)
    direction.set(x,y,z).normalize()
    joint.pose.copy(body).multiply(swing.setFromUnitVectors(axis,direction)).multiply(joint.bind)
  }
  function hinge(joint,angle){
    joint.pose.copy(joint.parent.pose).multiply(temp.setFromAxisAngle(Z,angle))
  }
  const handRest=sides.map(({hand})=>hand.node.quaternion.clone())
  let elapsed=0,active=false
  // AnimationMixer may skip an unchanged track. Restore exactly what it
  // last wrote before sampling, including when the next frame is grounded.
  function restore(){
    if(!active)return
    for(const j of joints){
      j.node.quaternion.copy(j.before)
      j.node.position.copy(j.offset)
    }
    active=false
  }
  function apply(dt,flight){
    const weight=clamp(flight?.blend??0,0,1)
    if(!weight)return
    active=true
    elapsed+=dt
    const t=elapsed,glide=smoothstep(Math.abs(flight.speed??0),0,11)
    const fast=smoothstep(Math.abs(flight.speed??0),8,18)
    const lift=clamp((flight.climb??0)/10,-1,1)
    const bank=clamp(flight.bank??0,-.62,.62)
    const breath=Math.sin(t*2.09),gust=Math.sin(t*1.31+.4)
    const pitch=.09+glide*.88+fast*.13-lift*(.06+glide*.26)+breath*.017
    roll.setFromAxisAngle(Z,bank+.016*gust)
    body.copy(roll).multiply(temp.setFromAxisAngle(X,pitch))
    tilt(hips,pitch)
    tilt(pelvis,pitch)
    tilt(spine,pitch)
    tilt(mid,pitch-.07*glide)
    tilt(chest,pitch-.25*glide+.016*breath)
    tilt(neck,pitch-.65*glide)
    // Spread extension along the thoracic and cervical spine. During a
    // bank the eyes turn into the bend and remain nearer the horizon.
    head.pose.setFromAxisAngle(Z,bank*.60)
      .multiply(temp.setFromAxisAngle(Y,-bank*.35+.035*gust))
      .multiply(temp.setFromAxisAngle(X,.035+.17*glide-.24*lift+.016*breath)).multiply(head.bind)
    for(const [i,side] of sides.entries()){
      const {s,shoulder,arm,elbow,hand,fingers,thigh,knee,ankle,toe}=side
      const wave=Math.sin(2.32*t+s*.78),adjust=s*bank*.19+wave*.036
      aim(shoulder,s,-.18+.12*glide,-.06)
      shoulder.pose.multiply(temp.setFromAxisAngle(X,-s*.29*glide))
      aim(arm,s*(.48+.39*glide),-.87+.375*glide+adjust,-.15+.06*glide+.05*wave)
      // Flex at the elbow around local -Z, then distribute pronation
      // between the forearm and palm rather than twisting the wrist alone.
      hinge(elbow,-.49+.09*glide-.052*wave)
      elbow.pose.multiply(temp.setFromAxisAngle(X,-s*(.14+.52*glide)))
      hand.pose.copy(elbow.pose).multiply(handRest[i])
        .multiply(temp.setFromAxisAngle(X,-s*(.07+.20*glide)))
        .multiply(temp.setFromAxisAngle(Z,.035+.043*wave))
      for(let n=0;n<5;n++){
        const {finger,middle,tip}=fingers[n]
        if(n===0){
          finger.pose.copy(hand.pose).multiply(temp.copy(hand.bind).invert()).multiply(finger.bind)
        }else{
          hinge(finger,.13-.102*glide+.014*n)
          finger.pose.multiply(temp.setFromAxisAngle(Y,s*(2.45-n)*.105))
        }
        hinge(middle,n===0?.21:.15-.077*glide+.015*n)
        hinge(tip,n===0?.19:.098-.051*glide)
      }
      // Keep one knee softer than the other in suspension. The ankles
      // trail behind the hips in cruise instead of retaining a walking kick.
      const flex=lerp(.28+s*.105,.075+s*.046,glide)+wave*.022
      tilt(thigh,pitch-flex)
      tilt(knee,pitch+lerp(.36+s*.09,.11+s*.056,glide)+.035*wave)
      tilt(ankle,pitch+.67+.19*glide+s*.072+.043*wave)
      tilt(toe,pitch+.67+.19*glide+s*.072+.043*wave)
    }
    for(const j of joints){
      j.before.copy(j.node.quaternion)
      j.offset.copy(j.node.position)
      j.local.copy(j.pose)
      if(j.parent)j.local.premultiply(temp.copy(j.parent.pose).invert())
      j.node.quaternion.slerp(j.local,weight)
      j.node.position.lerp(j.rest,weight)
    }
    // Pointing the ankles lengthens the hanging leg on takeoff. Maintain
    // clearance relative to the same foot-level origin the walker uses.
    hips.node.position.y+=weight*(.035+.074*(1-glide)+.021*breath+.009*gust)
  }
  return {apply,restore}
}
