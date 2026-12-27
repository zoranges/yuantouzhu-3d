import * as T from 'three'
import {faceSurface,earSurface,hairSurface,flyaways} from './faceShape.js'

// The head is modelled in mm. Use a dedicated, softly wrapped diffuse response:
// the reference albedo already contains ambient occlusion in the eyes and lips.
const vertex=/* glsl */`
  varying vec3 point, N, V;
  varying vec2 atlasUV;
  uniform float blink,clock;
  #ifdef FACIAL
    attribute float contour;
    varying float ring;
  #endif
  void main(){
    vec3 p = position;
    #ifdef FACIAL
      ring=contour;
      // Forward curve of the upper lid as it covers the cornea.
      vec2 d = (vec2(abs(p.x),p.y)-vec2(32.3,15.))/vec2(13.,5.);
      p.z += blink*exp(-dot(d,d))*1.2*step(45.,p.z);
    #endif
    #ifdef FRINGE
      float weight = (1.-smoothstep(3.,67.,p.y))*smoothstep(40.,85.,p.z);
      p.x += weight*.82*sin(clock*1.7+.036*p.x);
      p.z += weight*.58*cos(clock*1.22+.044*p.x);
    #endif
    point=position;
    N=normalMatrix*normal;
    atlasUV=uv;
    vec4 eyeP=modelViewMatrix*vec4(p,1.);
    V=-eyeP.xyz;
    gl_Position=projectionMatrix*eyeP;
  }
`
const prelude=/* glsl */`
  varying vec3 point, N, V;
  varying vec2 atlasUV;
  uniform sampler2D atlas;
  uniform float blink;
  uniform vec2 gaze;
  vec3 samplePx(vec2 px){
    return texture2D(atlas,vec2(px.x,1254.-px.y)/1254.).rgb;
  }
  float fall(float a,float b,float x){return 1.-smoothstep(a,b,x);}
  float fringe(vec2 px,vec3 rgb) {
    // Exclude the brows and lash lines from the free ends of the fringe.
    float x=px.x;
    float edge=477.+26.*smoothstep(410.,478.,x);
    float browL=smoothstep(335.,432.,x)*fall(edge-44.,edge+43.,x);
    float browR=smoothstep(684.,755.,x)*fall(839.,891.,x);
    float eyes=smoothstep(360.,424.,x)*fall(520.,567.,x)+smoothstep(688.,741.,x)*fall(849.,911.,x);
    float d=clamp(1.-rgb.r/.39,0.,1.);
    float hair=smoothstep(.12,.97,d);
    float lid=fall(598.,654.,px.y);
    float s=x+.21*px.y+sin(x*.17)*1.84+sin(x*.047)*4.1;
    float strands=.36*sin(s*1.21)+.36*cos(s*.83)+.49*sin(s*.26)+.35*cos(s*.09);
    float brows=max(browL,browR)*smoothstep(562.,639.,px.y+strands*31.);
    return max(fall(347.,407.,px.y),hair*(1.-brows)*mix(1.,lid,eyes));
  }
  vec3 normalV(){return normalize(N);}
  vec3 key=normalize(vec3(-.76,.56,.63));
  vec3 rim=normalize(vec3(-.82,.53,-.45));
`
const skin=/* glsl */`
  #ifdef FACIAL
    varying float ring;
  #endif
  vec2 lids(vec2 px,out float cornea){
    float dx=abs(px.x-634.)-154.;
    float h=dx/72.;
    float opening=max(0.,1.-h*h);
    float center=665.5-10.4*h+3.2*h*h;
    float top=center-19.*opening,base=center+17.*opening;
    float shut=center+12.*opening;
    float a=mix(top,shut,blink),b=mix(base,shut,blink);
    float y=px.y;
    float lash=fall(.92,1.1,abs(h))*fall(1.4,3.4,abs(y-a));
    if(y<a)y-=(a-top)*smoothstep(top-31.,a,y);
    else if(y>b)y+=(base-b)*fall(b,base+21.,y);
    else y=mix(top,base,(y-a)/max(.01,b-a));
    cornea=fall(.9,1.,abs(h))*smoothstep(top,top+6.,y)*fall(base-6.,base,y)*(1.-blink);
    vec2 result=vec2(px.x,y);
    result-=gaze*cornea*fall(30.,54.,abs(dx));
    return mix(result,vec2(px.x,top-1.),lash*blink);
  }
  void main(){
    vec3 n=normalV(),v=normalize(V);
    float facing=max(0.,dot(n,v));
    float side=abs(point.x);
    vec3 base=vec3(.785,.477,.393);
    float eye=0.,bounce=1.;
    #ifdef FACIAL
      vec2 px=vec2(atlasUV.x,1.-atlasUV.y)*1254.;
      vec2 warped=lids(px,eye);
      vec3 col=samplePx(warped);
      // Keep fine locks above the left lashes stationary during a blink.
      col=mix(col,samplePx(vec2(1267.-warped.x,warped.y)),
        blink*fall(34.,74.,abs(px.x-481.))*smoothstep(619.,641.,px.y)*fall(670.,686.,px.y));
      float edge=smoothstep(12.,64.,point.z)*fall(51.,67.,side)*smoothstep(-96.,-87.,point.y);
      float fore=fall(334.,418.,px.x)+fall(685.,723.,px.x)*smoothstep(548.,594.,px.x)+smoothstep(844.,915.,px.x);
      float brow=fall(47.,91.,abs(px.x-483.))*smoothstep(511.,592.,px.y)*fall(623.,650.,px.y);
      vec3 under=samplePx(vec2(1267.-px.x,px.y));
      float mask=max(fall(527.,614.,px.y)*fall(.083,.34,col.r),fore*fall(647.,756.,px.y));
      mask*=1.-eye;
      col=mix(col,under,brow);
      mask*=1.-brow;
      // Extend skin tone behind free hanging locks without duplicating the hair.
      col=mix(col,base*.68,clamp(mask*1.63,0.,1.));
      base=mix(base,col,edge);
      float shadeY=660.+47.*sin(px.x*.021)-177.*exp(-pow(abs(px.x-773.)/135.,2.));
      float shade=fall(shadeY-102.,shadeY+61.,px.y);
      base*=mix(vec3(1.),vec3(.67,.65,.70),shade*edge);
      float neck=fall(4.,8.4,ring);
      float throat=smoothstep(-19.,42.,point.z);
      float shadow=exp(-pow(abs(ring-3.6)/2.3,2.))*(.16+.84*smoothstep(-23.,29.,point.z));
      float collar=fall(0.,1.15,ring);
      float pore=fract(sin(dot(floor(point*2.6),vec3(7.11,19.7,31.2)))*42157.);
      float sideLight=fall(24.,72.,point.z);
      base*=1.-.19*sideLight-.17*fall(36.,64.,point.z)*smoothstep(-13.,16.,point.y)-.16*smoothstep(41.,68.,point.y);
      // Skin albedo continues through the jaw. Suppress rim light inside
      // the chin's occlusion cone, where a bright edge looks like a seam.
      base*=mix(vec3(1.),vec3(.93,.845,.805),neck);
      base*=1.-.18*neck*throat-.30*shadow-.29*collar+.038*neck*(pore-.5);
      bounce=smoothstep(4.7,8.,ring);
      eye*=edge;
    #else
      base=mix(base,texture2D(atlas,atlasUV).rgb,.81);
      base*=.81+.10*smoothstep(65.,81.,abs(point.x));
    #endif
    float hemi=dot(n,key)*.5+.5;
    vec3 light=vec3(.39,.45,.61)+vec3(.92,.705,.505)*smoothstep(.04,1.,hemi);
    vec3 color=base*light;
    float gloss=pow(max(dot(n,normalize(key+v)),0.),46.);
    color+=vec3(.024,.022,.021)*gloss*bounce;
    color+=vec3(.56,.33,.18)*pow(max(0.,dot(n,rim)),3.)*pow(1.-facing,1.5)*bounce;
    color+=vec3(.045,.059,.082)*pow(1.-facing,2.)*bounce;
    color=mix(color,base*(1.13+.15*hemi)+gloss*vec3(.025,.027,.029),eye*.76);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`
// Vary texture coordinates along the crown and behind the ear. All hair on
// the back uses the dark fibre region of the atlas, never any background.
const hair=/* glsl */`
  void main(){
    vec3 n=normalV(),v=normalize(V);
    if(!gl_FrontFacing)n=-n;
    float facing=clamp(dot(v,n),0.,1.);
    vec3 base;
    float alpha=1.;
    #ifdef FRINGE
      float a=atlasUV.x,t=atlasUV.y;
      vec2 px=vec2(632.+point.x*4.77,725.-point.y*4.77);
      vec3 col=samplePx(px);
      float front=smoothstep(22.,75.,point.z);
      float part=smoothstep(.42,.68,cos(a));
      float mask=fringe(px,col);
      mask*=1.-.86*smoothstep(620.,716.,px.y)*fall(19.,52.,abs(px.x-609.));
      alpha=mix(1.,mask,part);
      float atEdge=sin(168.*a+1.9*sin(a*42.+t*12.))*.012+.012*sin(428.*a-6.*t+sin(a*137.)*5.);
      atEdge+=.012*sin(236.*a+26.*sin(19.*a)-7.*t);
      alpha*=smoothstep(.003,.057,t+atEdge);
      if(alpha<.035)discard;
      // Flowing fibres around the temples and nape. Phase is periodic about
      // the centre back, with gradual changes in direction from root to tip.
      float u=a+.12*(t-.6)*sin(a*4.+t*2.)+.032*sin(4.*t+7.*a);
      float flow=u*418.+2.*sin(17.*u+4.*t);
      float band=.49*sin(u*27.+2.*t)+.22*cos(57.*u-t*1.3)+.21*cos(11.*u+t*3.);
      float fine=.20*cos(flow)+.13*sin(flow*1.66)+.10*sin(2.13*flow);
      vec3 fibre=vec3(.014,.010,.009)*(.93+band*.73+fine);
      fibre*=1.+.37*cos(6.*t+1.7*sin(u*5.));
      float dark=fall(.06,.24,col.r);
      base=mix(fibre,min(vec3(.065,.046,.038),col),front*dark);
      base*=.83+.23*smoothstep(.02,.42,t);
    #else
      base=mix(vec3(.003,.002,.003),vec3(.018,.013,.012),pow(atlasUV.x,3.));
    #endif
    float strand=pow(max(dot(n,normalize(key+v)),0.),10.);
    float edge=pow(max(0.,dot(n,rim)),3.)*pow(1.-facing,1.35);
    vec3 color=base*(.47+.76*max(0.,dot(n,key)))+strand*vec3(.012,.009,.009)
      +edge*vec3(.16,.083,.04)+pow(1.-facing,3.)*vec3(.018,.025,.036);
    gl_FragColor=vec4(color,alpha);
    #include <colorspace_fragment>
  }
`
export function makeFace(atlas,reduced=false) {
  atlas.colorSpace=T.SRGBColorSpace
  atlas.anisotropy=4
  const root=new T.Group()
  root.name='Visitor head'
  const uniforms={atlas:{value:atlas},blink:{value:0},gaze:{value:new T.Vector2()},clock:{value:0}}
  const surface=(defines,fragment,side=T.FrontSide)=>new T.ShaderMaterial({
    uniforms,defines,vertexShader:vertex,fragmentShader:prelude+fragment,side,toneMapped:false
  })
  const face=surface({FACIAL:1},skin),ear=surface({},skin)
  const layers=surface({FRINGE:1},hair,T.DoubleSide),strands=surface({},hair,T.DoubleSide)
  layers.transparent=true
  const levels=new T.LOD()
  root.add(levels)
  for(const low of [false,true]){
    const group=new T.Group()
    group.scale.setScalar(.001)
    const add=(name,geo,mat,shadow=true)=>{
      const mesh=new T.Mesh(geo,mat)
      mesh.name=name
      mesh.castShadow=shadow
      group.add(mesh)
    }
    add('Facial contours',faceSurface(low),face)
    add('Ear L',earSurface(1,low),ear)
    add('Ear R',earSurface(-1,low),ear)
    add('Parted hair',hairSurface(low),layers)
    if(!low)add('Loose strands',flyaways(),strands,false)
    levels.addLevel(group,low?1.48:0,.08)
  }
  let elapsed=0,nextBlink=3.6,cycle=0
  function update(dt){
    if(reduced)return
    elapsed+=dt
    const phase=elapsed-nextBlink
    const ease=T.MathUtils.smoothstep
    const close=ease(phase,-.078,.014)*(1-ease(phase,.028,.156))
    uniforms.blink.value=close
    uniforms.clock.value=elapsed
    uniforms.gaze.value.set(1.7*Math.sin(elapsed*1.17)+.68*Math.sin(elapsed*4.6),.78*Math.sin(elapsed*1.87))
    if(phase>.19)nextBlink+=[4.73,3.18,5.32,3.48][cycle++%4]
  }
  function dispose(){
    root.traverse(n=>n.geometry?.dispose())
    for(const m of [face,ear,layers,strands,atlas])m.dispose()
  }
  return {root,update,dispose,skinColor:0xe9b8a1}
}
export async function createFace(){
  const texture=await new T.TextureLoader().loadAsync('./avatar/front.png')
  return makeFace(texture,matchMedia('(prefers-reduced-motion: reduce)').matches)
}
