import {terminal} from './terminal.js'
import {clamp} from './geo.js'

// Distances in metres about the Changchun Bridge origin. Angles match Three's Y rotation.
export const bearing=(dx,dz)=>Math.atan2(-dx,-dz)
export const deltaAngle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
const cs=Math.cos(1.357),sn=Math.sin(1.357)
export function bridgeSurface(x,z) {
  const s=Math.abs(x*cs-z*sn),d=Math.abs(x*sn+z*cs)
  if(s>9.6 || d>1.99)return null
  // Smooth the 30 cm treads slightly for the pelvis. The shoes meet the upper tread.
  const y=1.46+2.73*Math.cos(Math.max(0,s-.15)*Math.PI/19.2)**1.44+.024
  return {y,rail:d>1.28}
}
export function walkRoutes(vector) {
  const path=i=>vector.paths[i][1]
  const south=path(65).slice().reverse()
  return [
    [[.4,-1.84],path(66)[1],...south.slice(1),path(70)[1],path(68)[1],...path(69),...path(67).slice(0,-1).reverse(),...path(73).slice(10,14)],
    [[-99,94.5],[-115.35,92.73],[-125.16,89.06],[-128.86,82.59],[-128.72,74.36],[-119.17,66.62],[-107.67,59.19]],
    [[738,111],[735,98],[724,95],[722.5,83],[726,73],[733,67],[745,67],[753,75],[755,87],[750,95],[735,98]],
    [[1098,160],[1104.21,169.94],[1114.9,187.5],...path(105).slice(8,11)],
    [[96,-134],[82,-134],[56.28,-99.16],[28.9,-104.36]],
    [[-2260.5,1238],[-2264.77,1225.82],[-2272,1204],[-2278,1185.5],[-2284,1167.1],[-2293.8,1137.1]],
    [...path(64).slice().reverse(),path(66)[1],...south.slice(1)],
    [[9.2,66.3],...south.slice(-2),path(70)[1],path(68)[1],...path(69),...path(67).slice(0,-1).reverse()],
    [[-16.2,76.05],path(70)[1],path(68)[1],...path(69),...path(67).slice(0,-1).reverse(),...path(73).slice(10,14)]
  ]
}
export const entries=[
  [.4,-1.84,0,0],[-115.35,92.73,-133,90],[738,111,739,82],
  [1098,160,1126,166],[84,-134,56,-100],[-2260.5,1238,-2257,1194],
  [36.25,-56.44,25,-51.86],[9.2,66.3,-5.64,69.8],[-16.2,76.05,-36,79]
]
export function makeWalkway(terrain,trails,objects,piers) {
  const cells=new Map(),cell=(x,z)=>Math.floor(x/8)*20000+Math.floor(z/8)
  for(const o of objects) {
    const size=(o.r??Math.hypot(o.w,o.d)/2)+.5
    for(let x=o.x-size;x<=o.x+size+8;x+=8)for(let z=o.z-size;z<=o.z+size+8;z+=8){
      const id=cell(x,z)
      if(!cells.has(id))cells.set(id,[])
      cells.get(id).push(o)
    }
    if(o.w){o.cos=Math.cos(o.rot||0);o.sin=Math.sin(o.rot||0)}
  }
  const empty=[]
  function occupied(x,z,pad=.285,forCamera=false){
    for(const o of cells.get(cell(x,z))||empty){
      if(forCamera && o.low)continue
      const a=x-o.x,b=z-o.z
      if(o.r!=null){
        if(a*a+b*b<(o.r+pad)**2)return true
      }else if(Math.abs(a*o.cos-b*o.sin)<o.w/2+pad&&Math.abs(b*o.cos+a*o.sin)<o.d/2+pad)return true
    }
    return false
  }
  function pierHeight(x,z) {
    let top=null
    const a=x-91,b=z+133
    const u=x-terminal.x,v=z-terminal.z,c=Math.cos(terminal.angle),s=Math.sin(terminal.angle)
    if(Math.abs(c*u-s*v)<12.97&&Math.abs(s*u+c*v)<10.03)top=1.7
    if(Math.abs(a*.93937-b*.34290)<13.17&&Math.abs(b*.93937+a*.3429)<10.68)top=1.7
    for(const p of piers){
      if(x<p.minX||x>p.maxX||z<p.minZ||z>p.maxZ)continue
      const dx=x-p.x,dz=z-p.z,t=(dx*p.dx+dz*p.dz)/p.len
      if(t<-.1||t>p.len+.1)continue
      const lateral=Math.abs(dx*p.dz-dz*p.dx)/p.len
      if(lateral<p.w*.5-.47)top=Math.max(top||0,p.y)
    }
    return top
  }
  // An impassable surface returns null. Terrain interpolation matches the same mesh used in the scene.
  function surface(x,z) {
    if(x< -2650||x>2120||z< -570||z>1510)return null
    const bridge=bridgeSurface(x,z)
    if(bridge)return bridge.rail?null:bridge.y
    if(occupied(x,z))return null
    const pier=pierHeight(x,z)
    if(pier!==null)return pier
    const road=trails.heightAt(x,z)
    if(road!=null)return road
    const land=terrain.surface?terrain.surface(x,z):terrain.height(x,z)
    if(land<.97)return null
    return land
  }
  function canStep(pos,dx,dz) {
    const y=surface(pos.x+dx,pos.z+dz)
    if(y===null)return false
    const extent=Math.hypot(dx,dz)
    if(Math.abs(y-pos.y)>.135+.85*extent && !(Math.abs(y-pos.y)<.38 && (pierHeight(pos.x,pos.z)!==null||pierHeight(pos.x+dx,pos.z+dz)!==null))) return false
    pos.x+=dx;pos.y=y;pos.z+=dz
    return true
  }
  function move(pos,dx,dz) {
    const step=Math.hypot(dx,dz)
    if(step<.00001)return 0
    const x=pos.x,z=pos.z,n=Math.ceil(step/.065)
    dx/=n;dz/=n
    for(let i=0;i<n;i++) {
      if(canStep(pos,dx,dz))continue
      if(bridgeSurface(pos.x,pos.z)){
        const along=dx*cs-dz*sn
        if(canStep(pos,cs*along,-sn*along))continue
      }
      canStep(pos,dx,0)
      canStep(pos,0,dz)
    }
    return Math.hypot(pos.x-x,pos.z-z)
  }
  return {move,surface,occupied,pierHeight}
}
