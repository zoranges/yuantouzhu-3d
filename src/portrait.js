import * as T from 'three'

// Portrait mode keeps the actual park behind the same animated visitor. A
// small linear-light render target isolates the scenery from the soft-focus
// pass, so that even fine hair silhouettes stay sharp against bright water.
export function portraitPass(renderer,visitor) {
  const floating=renderer.extensions.has('EXT_color_buffer_float')
  const park=new T.WebGLRenderTarget(1,1,{
    type:floating?T.HalfFloatType:T.UnsignedByteType,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  })
  const portrait=new T.Scene()
  const offset=new T.Vector2()
  const lens=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{lake:{value:park.texture},radius:{value:offset}},
    depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 screen;
      void main(){
        screen=uv;
        gl_Position=vec4(position.xy,1.,1.);
      }
    `,
    fragmentShader:`
      varying vec2 screen;
      uniform sampler2D lake;
      uniform vec2 radius;
      void main(){
        vec2 dir=vec2(.95,.31);
        vec3 sum=vec3(0.);
        const mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
        for(int i=0;i<32;i++){
          dir=turn*dir;
          sum+=min(texture2D(lake,screen+dir*sqrt((float(i)+.5)/32.)*radius,2.2).rgb,vec3(5.));
        }
        vec2 d=screen-.5;
        vec3 color=sum/32.*(1.-.72*dot(d,d));
        gl_FragColor=vec4(color*.78+vec3(.009,.008,.014),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }))
  lens.frustumCulled=false
  lens.renderOrder=-999
  const fill=new T.HemisphereLight(0xe2eeff,0xeacfbc,1.86)
  const sun=new T.DirectionalLight(0xffdfcb,1.76)
  const rim=new T.DirectionalLight(0xffe3c4,1.41)
  portrait.add(lens,fill,sun,sun.target,rim,rim.target)
  const axis=new T.Vector3(),previous=new T.Matrix4()
  let last=-Infinity,oldFov=0
  return function draw(scene,camera,t,closeup){
    if(!closeup){
      if(visitor.parent===portrait){
        scene.add(visitor)
        renderer.shadowMap.needsUpdate=true
        last=-Infinity
      }
      renderer.render(scene,camera)
      return
    }
    if(visitor.parent!==portrait)portrait.add(visitor)
    const w=Math.max(1,Math.round(Math.min(570,innerWidth*.46))),h=Math.max(1,Math.round(w/camera.aspect))
    camera.updateMatrixWorld()
    // Slow camera drift and the subtle water animation only need a low
    // refresh rate behind a portrait. Orbit and zoom always update immediately.
    const m=camera.matrixWorld.elements,prev=previous.elements
    if(t-last>.085||Math.abs(m[8]-prev[8])+Math.abs(m[9]-prev[9])+Math.abs(m[10]-prev[10])>.002||
      park.width!==w||park.height!==h||camera.fov!==oldFov){
      park.setSize(w,h)
      previous.copy(camera.matrixWorld);oldFov=camera.fov;last=t
      const blur=T.MathUtils.clamp(29/camera.fov,.8,1.6)*.019
      offset.set(blur/camera.aspect,blur)
      renderer.setRenderTarget(park)
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
    }
    sun.position.copy(axis.set(-.76,.56,.63).applyQuaternion(camera.quaternion))
    rim.position.copy(axis.set(-.82,.53,-.45).applyQuaternion(camera.quaternion))
    renderer.render(portrait,camera)
  }
}
