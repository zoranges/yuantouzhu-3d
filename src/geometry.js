import * as T from 'three'
export const V=(...v)=>new T.Vector3(...v)
export const tau=2*Math.PI
export const mix=(a,b,t)=>a+(b-a)*t
export function random(seed=3437) {
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
}
export const tint=(c,k)=>new T.Color(c).multiplyScalar(k)
const unit=new T.BoxGeometry(), rock=new T.IcosahedronGeometry(1,1)
// Perturb identical vertices together, preserving watertight faces.
const rockPos=rock.attributes.position
for(let i=0;i<rockPos.count;i++){
  const x=rockPos.getX(i),y=rockPos.getY(i),z=rockPos.getZ(i)
  const k=.93+.19*Math.sin(x*17+y*13.4+z*7.36)
  rockPos.setXYZ(i,k*x,k*y,k*z)
}
rock.computeVertexNormals()
const cylinder=new Map()
function tube(n,t) {
  const k=n+':'+t
  if(!cylinder.has(k))cylinder.set(k,new T.CylinderGeometry(t,1,1,n))
  return cylinder.get(k)
}
const up=V(0,1,0), scratch=V(),normal=new T.Matrix3(),col=new T.Color()
const mat4=new T.Matrix4(), q=new T.Quaternion(), rotation=new T.Euler(),scale=V()
export class Batch {
  pos=[]; normal=[]; rgb=[]; uv=[]; index=[]
  add(geo,m,c) {
    const v=geo.attributes.position, n=geo.attributes.normal, idx=geo.index, base=this.pos.length/3
    normal.getNormalMatrix(m)
    col.set(c)
    for(let i=0;i<v.count;i++) {
      scratch.fromBufferAttribute(v,i).applyMatrix4(m)
      this.pos.push(scratch.x,scratch.y,scratch.z)
      scratch.fromBufferAttribute(n,i).applyNormalMatrix(normal)
      this.normal.push(scratch.x,scratch.y,scratch.z)
      this.rgb.push(col.r,col.g,col.b)
    }
    if(idx)for(let i=0;i<idx.count;i++)this.index.push(idx.array[i]+base)
    else for(let i=0;i<v.count;i++)this.index.push(i+base)
  }
  box(x,y,z,w,h,d,c,ry=0,rz=0,rx=0) {
    this.add(unit,mat4.compose(scratch.set(x,y,z),q.setFromEuler(rotation.set(rx,ry,rz,'YXZ')),scale.set(w,h,d)),c)
  }
  rock(x,y,z,w,h,d,c,angle) {
    this.add(rock,mat4.compose(scratch.set(x,y,z),q.setFromEuler(rotation.set(.24*Math.sin(angle*7),angle,.34*Math.cos(angle*5))),scale.set(w,h,d)),c)
  }
  beam(a,b,r,c,n=7,t=1) {
    const dir=V().subVectors(b,a)
    const len=dir.length()
    if(len<.0001)return
    this.add(tube(n,t),mat4.compose(scratch.lerpVectors(a,b,.5),q.setFromUnitVectors(up,dir.normalize()),scale.set(r,len,r)),c)
  }
  post(x,y,z,r,h,c,n=10,t=1) {this.beam(V(x,y,z),V(x,y+h,z),r,c,n,t)}
  floor(y,r,h,c,n) {
    this.add(tube(n,1),mat4.compose(scratch.set(0,y+h*.5,0),q.setFromAxisAngle(up,-Math.PI/n),scale.set(r,h,r)),c)
  }
  quad(a,b,c,d,color,uv) {
    const base=this.pos.length/3
    scratch.subVectors(b,a).cross(V().subVectors(d,a)).normalize()
    col.set(color)
    for(const p of [a,b,c,d]) {
      this.pos.push(p.x,p.y,p.z)
      this.rgb.push(col.r,col.g,col.b)
      this.normal.push(scratch.x,scratch.y,scratch.z)
    }
    this.index.push(base,base+1,base+2,base,base+2,base+3)
    if(uv)this.uv.push(...uv)
  }
  build(material,shadows=true) {
    if(!this.pos.length)return new T.Group()
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normal,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    if(this.uv.length)g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.index)
    const mesh=new T.Mesh(g,material)
    mesh.castShadow=mesh.receiveShadow=shadows
    return mesh
  }
}
// Tiled, world-space microtexture. No per-primitive seams.
export function texturedMaterial(strength,stoneMap=null) {
  const rng=random(),size=256, pixels=new Uint8Array(size*size)
  for(let i=0;i<pixels.length;i++)pixels[i]=rng()*255
  const tex=new T.DataTexture(pixels,size,size,T.RedFormat)
  tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.needsUpdate=true
  const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  m.onBeforeCompile=s=>{
    s.uniforms.grainMap={value:tex}
    if(stoneMap)s.uniforms.stoneMap={value:stoneMap}
    s.uniforms.grainStrength={value:strength}
    s.vertexShader='varying vec3 coord;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n coord = position;')
    s.fragmentShader='uniform sampler2D grainMap; uniform float grainStrength; varying vec3 coord;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 xy=coord.xz+vec2(0.53,1.0)*coord.y;
      float n=texture2D(grainMap,xy*.43).r*.45+texture2D(grainMap,xy*.09).r*.32+texture2D(grainMap,xy*.011).r*.23;
      diffuseColor.rgb*=1.0+(n-.5)*grainStrength;
    `)
  }
  if(stoneMap) {
    const compile=m.onBeforeCompile
    m.customProgramCacheKey=()=>'rock'
    m.onBeforeCompile=s=>{
      compile(s)
      s.fragmentShader='uniform sampler2D stoneMap;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 blend=abs(normalize(cross(dFdx(coord), dFdy(coord))));
      blend=pow(blend,vec3(5.));
      blend/=max(.01,dot(blend,vec3(1.)));
      vec3 stoneRgb=texture2D(stoneMap,coord.yz*.34).rgb*blend.x
                   +texture2D(stoneMap,coord.xz*.34).rgb*blend.y
                   +texture2D(stoneMap,coord.xy*.34).rgb*blend.z;
      diffuseColor.rgb*=stoneRgb*3.4*smoothstep(-.46,.71,coord.y);
      `)
    }
  }
  return m
}
