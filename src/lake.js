import * as T from 'three'
import {Water} from 'three/addons/objects/Water.js'
import {clamp} from './geo.js'
import {random,tau} from './geometry.js'

// A small area around the causeway needs both the channel opening and the
// protected water behind the embankment. R is shelter, G is local water depth.
export function shelter(x,z) {
  const edge=(d,r)=>clamp(.5+d/r,0,1)
  const inner=edge(x+z*.215,8)*edge(z+47,9)*edge(57-z,10)
  const lotus=edge(z-29,9)*edge(107-z,9)*edge(x+105,12)*edge(8-x,5)
  return Math.max(inner,lotus)
}
function waterMask(terrain){
  const n=512,raw=new Uint8Array(n*n*2)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)*.75-192,z=(j+.5)*.75-192,k=(j*n+i)*2
    raw[k]=Math.round(255*shelter(x,z))
    raw[k+1]=Math.round(255*clamp(-terrain.surface(x,z)*.29,0,1))
  }
  const map=new T.DataTexture(raw,n,n,T.RGFormat)
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// The Three.js water object owns the planar reflection and oblique clip
// plane. The visible surface uses a short fetch in the garden, a longer
// crosswind on the open lake, and muted, suspended-sediment scattering.
export function lake(normals,small,sun,terrain) {
  normals.wrapS=normals.wrapT=T.RepeatWrapping
  const water=new Water(new T.PlaneGeometry(28000,28000),{
    textureWidth:small?512:1280,textureHeight:small?384:768,
    waterNormals:normals,sunDirection:sun,sunColor:0xffedcf,
    distortionScale:1,fog:true
  })
  water.name='太湖 · 长春桥内外水域'
  water.rotation.x=-Math.PI*.5
  const m=water.material
  m.uniforms.localWater={value:waterMask(terrain)}
  const frag=m.fragmentShader
  const start=frag.indexOf('vec4 noise = getNoise('),end=frag.indexOf('gl_FragColor =',start)
  if(start<0||end<0)throw new Error('Three.Water shader changed')
  m.fragmentShader='uniform sampler2D localWater;\n'+frag.slice(0,start)+`
    vec2 p=worldPosition.xz;
    vec3 toEye=eye-worldPosition.xyz;
    float dist=max(.01,length(toEye));
    vec3 dir=toEye/dist;
    vec2 shore=texture2D(localWater,p/384.+.5).rg;
    float local=1.-smoothstep(168.,192.,max(abs(p.x),abs(p.y)));
    float pond=max(shore.r*local,smoothstep(240.,405.,p.x));
    float edge=(1.-shore.g)*local;
    vec2 flow=mat2(.86,-.51,.51,.86)*p;
    vec2 a=texture2D(normalSampler,flow/vec2(27.,15.)+time*vec2(.013,-.024)).rg-.5;
    vec2 b=texture2D(normalSampler,p.yx/vec2(5.9,9.6)+time*vec2(-.033,.012)).gr-.5;
    vec2 c=texture2D(normalSampler,flow/vec2(94.,56.)+time*vec2(.002,-.006)).rg-.5;
    vec2 swell=texture2D(normalSampler,p/375.+time*vec2(.0005,-.002)).rg-.5;
    float gust=clamp(.91+swell.x*1.7+c.y*.48,.54,1.35);
    float openWater=(1.-.79*pond)*(1.-.36*edge);
    vec2 slope=(a*.60+b*.42+c*.29+swell*.076)*gust*openWater;
    vec3 N=normalize(vec3(slope.x,1.,slope.y));
    float facing=clamp(dot(dir,N),0.,1.);
    // Perspective changes how far a ripple can displace the reflected image.
    vec2 offset=(mat3(viewMatrix)*vec3(slope.x,0.,slope.y)).xy*vec2(.48,.71);
    offset.y+=dot(slope,dir.xz)*.80;
    vec2 uv=mirrorCoord.xy/mirrorCoord.w+offset*(.112+.26/max(2.,dist));
    vec2 blur=vec2(.0012,.0022)*(.44+openWater*2.6);
    vec3 mirror=texture2D(mirrorSampler,uv).rgb*.42;
    mirror+=.145*(texture2D(mirrorSampler,uv+blur).rgb+texture2D(mirrorSampler,uv-blur).rgb+
      texture2D(mirrorSampler,uv+vec2(blur.x,-blur.y)).rgb+texture2D(mirrorSampler,uv+vec2(-blur.x,blur.y)).rgb);
    // The captured sky varies more strongly in blue than Taihu does. Scatter
    // longer wavelengths into the reflection, preserving silhouettes.
    mirror=mix(mirror,vec3(dot(mirror,vec3(.24,.63,.13))),.34+.17*pond);
    float lit=getShadowMask();
    vec3 deep=mix(vec3(.055,.143,.151),vec3(.062,.078,.042),pond);
    deep=mix(deep,vec3(.107,.111,.062),edge*.54);
    deep*=1.+(swell.x*.49+c.x*.28)*openWater;
    deep*=mix(.52,1.,lit)*(1.-.26*edge);
    float fresnel=.054+.66*pow(1.-facing,3.45);
    float reflection=mix(fresnel,.20+.57*pow(1.-facing,2.25),pond);
    reflection*=1.-.55*smoothstep(115.,830.,dist);
    vec3 skyGlow=vec3(.47,.60,.68);
    mirror=mix(mirror,skyGlow,openWater*(.32+.40*smoothstep(45.,350.,dist)));
    float sparkle=max(0.,dot(normalize(sunDirection+dir),N));
    float sunGlint=(4.2*pow(sparkle,780.)+.19*pow(sparkle,66.))*lit;
    vec3 outgoingLight=mix(deep,mirror,reflection)+sunGlint*sunColor;
    outgoingLight+=vec3(.075,.105,.14)*(1.-pond)*pow(1.-facing,1.4)*(.36+1.6*slope.y);
    `+frag.slice(end)
  m.fragmentShader=m.fragmentShader.replace('#include <fog_fragment>',`
    #ifdef USE_FOG
      float haze=1.-exp(-.00072*dist);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze);
    #endif
  `)
  return water
}

// Windrows of petals accumulate in eddies against the inner bank. They
// follow the water rather than the camera and leave the central arch clear.
export function petalRafts(terrain,time){
  const rng=random(3139),pos=[],colors=[],index=[]
  for(const [x0,z0,len,width,heading,n] of [
    [6.9,-8.6,8,.56,-1.29,1900],[9.6,-18.3,9,.81,-1.32,3300],
    [14.9,-23,9,1.12,-.96,2600],[18,-6,7,.54,1.8,960],
    [6.2,13,12,1.2,1.44,3500],[12.4,26,8,.62,1,1900],
    [23,2,8,.86,1.14,2200],[22.1,14,14,.78,1.17,2500],
    [-22,53,10,.76,1.03,1500],[-55,36,11,.72,2.83,1700]]){
    const co=Math.cos(heading),si=Math.sin(heading)
    for(let i=0;i<n;i++){
      const u=(rng()-rng())*len,v=(rng()-rng())*width*(1.8+4*rng()**4)+Math.sin(u*.87)*.55+u*u*.023
      const x=x0+co*u-si*v,z=z0+si*u+co*v
      if(Math.hypot(x,z)<3.8||terrain.surface(x,z)>-.26)continue
      const r=.009+rng()**1.5*.017,theta=rng()*tau,l=r*Math.cos(theta),d=r*Math.sin(theta)
      const k=pos.length/3,y=.011+.005*rng(),c=.58+.41*rng(),g=.49+.3*rng()
      for(const [a,b] of [[-1,0],[0,.71],[1,0],[0,-.71]]){
        pos.push(x+l*a-d*b,y,z+d*a+l*b);colors.push(c,c*g,c*(g+.071))
      }
      index.push(k,k+1,k+2,k,k+2,k+3)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(index)
  const mat=new T.MeshBasicMaterial({vertexColors:true,polygonOffset:true,polygonOffsetUnits:-1,polygonOffsetFactor:-1})
  mat.onBeforeCompile=s=>{
    s.uniforms.driftTime=time
    s.vertexShader='uniform float driftTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.xz+=.072*vec2(sin(driftTime*.57+position.z*.55),cos(driftTime*.69+position.x*.61));
    `)
  }
  const raft=new T.Mesh(geo,mat)
  raft.name='内湖 · 浮樱'
  return raft
}

