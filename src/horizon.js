import * as T from 'three'

// Sky with humid, pale horizon to blend the far shore into the atmosphere.
export function skyDome(map){
  const mat=new T.ShaderMaterial({
    depthWrite:false,side:T.BackSide,uniforms:{panorama:{value:map}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader:`
      uniform sampler2D panorama;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        float u=atan(d.z,d.x)/6.2831853+.5-2.5/6.2831853;
        vec3 sky=texture2D(panorama,vec2(fract(u),asin(d.y)/3.14159265+.5)).rgb;
        sky=mix(sky*vec3(.75,1.02,1.29),vec3(.62,.81,.94),.094);
        vec3 mist=vec3(1.03,1.13,1.21);
        sky=mix(mist,sky,smoothstep(-.025,.32,d.y));
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const sky=new T.Mesh(new T.SphereGeometry(20,32,16),mat)
  sky.frustumCulled=false;sky.renderOrder=-999
  return sky
}
