import {
  Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, Vector3,
  CylinderGeometry, TubeGeometry, CatmullRomCurve3, MathUtils, TorusGeometry,
  DoubleSide, AdditiveBlending
} from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const {clamp,smoothstep}=MathUtils
const vec=(...a)=>new Vector3(...a)

// The nozzles sit behind the waist in the rig's original +Z bind frame.
// A single rigid mount keeps the pack aligned through both animation layers.
export function attachJetpack(scene){
  const mount=scene.getObjectByName('Bip01_Spine2')
  const pack=new Group()
  pack.name='Jetpack'
  pack.position.set(0,1.283,-.219)
  const paint=(color,metalness,roughness)=>new MeshStandardMaterial({color,metalness,roughness})
  const graphite=paint(0x28333e,.34,.41),steel=paint(0x8698a4,.47,.29)
  const shell=paint(0xf5f1df,.13,.31),trim=paint(0xf88932,.2,.31)
  const light=new MeshBasicMaterial({color:0x8af7ff,toneMapped:false})
  const batches=new Map()
  function part(material,geometry,x,y,z){
    if(!batches.has(material))batches.set(material,[])
    if(geometry.index){const original=geometry;geometry=original.toNonIndexed();original.dispose()}
    batches.get(material).push(geometry.translate(x,y,z))
  }
  function box(m,x,y,z,w,h,d,r=.006){
    part(m,new RoundedBoxGeometry(w,h,d,2,r),x,y,z)
  }
  function tube(m,points,r=.009){
    const path=new CatmullRomCurve3(points.map(a=>vec(...a)))
    part(m,new TubeGeometry(path,24,r,8,false),0,0,0)
  }
  function drum(m,x,y,z,top,bottom,h){
    part(m,new CylinderGeometry(top,bottom,h,24),x,y,z)
  }

  // Load plate, insulated cowling and recessed intake louvers.
  box(graphite,0,-.013,.086,.332,.408,.063,.026)
  box(steel,0,.004,.026,.281,.408,.105,.036)
  box(graphite,0,-.004,-.023,.236,.442,.126,.037)
  box(shell,0,.047,-.074,.19,.301,.075,.029)
  box(graphite,0,.072,-.111,.136,.165,.018,.009)
  for(let i=0;i<6;i++)box(steel,0,.132-i*.021,-.122,.115,.008,.009,.003)
  box(trim,0,-.04,-.114,.158,.022,.009)
  box(graphite,0,-.137,-.082,.14,.06,.03)
  box(light,0,-.137,-.098,.111,.014,.005)
  tube(steel,[[-.065,.185,0],[-.05,.245,.012],[.05,.245,.012],[.065,.185,0]],.013)
  for(const s of [-1,1]){
    // Flat harness wraps over each shoulder. Keep the front clear of the neck.
    const strap=new CatmullRomCurve3([
      [s*.115,.098,.058],[s*.123,.202,.107],[s*.13,.228,.179],
      [s*.131,.191,.273],[s*.124,.096,.329],[s*.128,-.051,.335],
      [s*.164,-.141,.291],[s*.181,-.162,.188],[s*.126,-.151,.095]
    ].map(a=>vec(...a)))
    const webbing=new TubeGeometry(strap,40,.009,10,false)
    const attr=webbing.attributes.position
    for(let i=0;i<=40;i++){
      const p=strap.getPointAt(i/40)
      for(let j=0;j<=10;j++){
        const k=i*11+j
        attr.setX(k,p.x+(attr.getX(k)-p.x)*2.6)
      }
    }
    webbing.computeVertexNormals()
    part(graphite,webbing,0,0,0)
    box(steel,s*.125,.055,.335,.051,.036,.015)
    box(graphite,s*.125,.055,.343,.036,.018,.008)
    const x=s*.187,z=-.011
    box(graphite,x,-.015,.042,.104,.31,.081,.012)
    tube(trim,[[s*.1,.146,0],[s*.137,.186,-.039],[x,.197,-.025],[x,.168,z]],.011)
    tube(steel,[[s*.071,-.176,-.064],[s*.114,-.193,-.065],[x,-.156,z]],.013)
    drum(steel,x,.149,z,.047,.07,.056)
    drum(graphite,x,.182,z,.044,.044,.024)
    drum(shell,x,.002,z,.07,.07,.241)
    for(const y of [-.119,.121]){
      drum(graphite,x,y,z,.074,.074,.026)
      drum(steel,x,y+.001,z,.075,.075,.009)
    }
    drum(trim,x,.079,z,.071,.071,.035)
    drum(steel,x,-.151,z,.067,.052,.043)
    drum(graphite,x,-.193,z,.051,.071,.058)
    drum(trim,x,-.216,z,.071,.072,.015)
    drum(steel,x,-.234,z,.072,.074,.021)
    drum(graphite,x,-.246,z,.065,.055,.01)
    part(light,new TorusGeometry(.051,.005,7,24).rotateX(Math.PI/2),x,-.25,z)
    box(graphite,x,.005,z-.069,.028,.085,.006)
    box(light,x,.006,z-.073,.012,.061,.005)
  }
  for(const [material,parts] of batches){
    const mesh=new Mesh(mergeGeometries(parts),material)
    mesh.castShadow=mesh.receiveShadow=material!==light
    pack.add(mesh)
    parts.forEach(g=>g.dispose())
  }

  // Tapered 3D exhaust with a hot inner core, cool translucent envelope and
  // moving shock cells. Both engines share the meshes' geometry and shaders.
  const time={value:0},power={value:0}
  function exhaustMaterial(halo){
    return new ShaderMaterial({
      uniforms:{time,power},defines:halo?{HALO:1}:{},
      transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,
      ...(halo?{blending:AdditiveBlending}:{}),
      vertexShader:`
        uniform float time;
        varying float f;
        varying float rim;
        void main(){
          f=clamp(-position.y,0.,1.);
          vec3 p=position;
          p.xz*=1.+.095*sin(38.*f-29.*time)+.046*sin(f*57.+time*22.);
          p.x+=f*f*.012*sin(17.*time+f*15.);
          vec4 v=modelViewMatrix*vec4(p,1.);
          rim=abs(dot(normalize(normalMatrix*normal),normalize(v.xyz)));
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        uniform float power;
        uniform float time;
        varying float f;
        varying float rim;
        void main(){
          float cell=.86+.14*sin(32.*f-16.*time);
          float edge=smoothstep(.0,.75,rim);
          float a=(1.-smoothstep(.08,1.,f))*cell*power;
          #ifdef HALO
            gl_FragColor=vec4(.025,.42,1.,a*edge*.53);
          #else
            vec3 col=mix(vec3(.055,.52,1.),vec3(.92,1.,1.),edge*(1.-smoothstep(.0,.71,f)));
            gl_FragColor=vec4(col,a*(.55+.45*edge));
          #endif
        }`
    })
  }
  const plume=new CylinderGeometry(.052,.004,1,18,32,true).translate(0,-.5,0)
  const core=exhaustMaterial(false),halo=exhaustMaterial(true)
  const engines=[-1,1].map(s=>{
    const engine=new Group()
    engine.name=s<0?'JetRight':'JetLeft'
    engine.position.set(s*.187,-.25,-.011)
    const inner=new Mesh(plume,core),glow=new Mesh(plume,halo)
    glow.scale.set(1.72,1.15,1.72)
    inner.renderOrder=3;glow.renderOrder=4
    engine.add(inner,glow)
    pack.add(engine)
    return engine
  })
  mount.attach(pack)
  function update(dt,flight){
    const blend=clamp(flight?.blend??0,0,1)
    time.value=(time.value+dt)%3600
    const cruise=smoothstep(flight?.speed??0,0,18)
    const lift=clamp((flight?.climb??0)/9,-1,1)
    const bank=clamp(flight?.bank??0,-.5,.5)
    power.value=smoothstep(blend,0,.45)
    for(let i=0;i<2;i++){
      const jet=engines[i],side=i*2-1
      jet.visible=blend>.005
      const shimmer=.021*Math.sin(time.value*31+i*2.7)+.012*Math.sin(time.value*17+i)
      jet.scale.y=blend*(.53+.56*cruise+.27*lift+.11*side*bank+shimmer)
      jet.rotation.set(.17+.16*cruise-.085*lift,0,side*(.105+.046*cruise))
    }
  }
  function dispose(){
    pack.removeFromParent()
    const resources=new Set()
    pack.traverse(o=>{if(o.isMesh){resources.add(o.geometry);resources.add(o.material)}})
    resources.forEach(resource=>resource.dispose())
  }
  update(0)
  return {pack,update,dispose}
}
