import * as T from 'three'
import {clamp,places} from './geo.js'
import {bearing,bridgeSurface,deltaAngle,entries,walkRoutes} from './walkway.js'
import {V} from './geometry.js'
import {createFlight} from './flight.js'

const el=id=>document.getElementById(id)
// Model anchors are for virtual interpretation only. Do not use these
// estimated coordinates to change the GPS fix or direct a real visitor.
export const nearbySites=[
  ...places.map((p,i)=>({...p,radius:[24,27,37,35,45,52,16,18,22][i]})),
  {name:'涵万轩',x:25.32,z:-41.04,radius:17,desc:'从太湖佳绝处的门洞穿过，沿湖向南，留意水边白墙黛瓦的涵万轩。',note:'隔着内湖可远望绛雪轩。两轩与湖堤、长春桥共同组成沿水展开的园林景观。'},
  {name:'绛雪轩',x:27.61,z:40.91,radius:23,desc:'绛雪轩临水而建，和对岸的涵万轩隔湖相望。',note:'走到另一侧，可以在檐下找到“长春花漪”四字。'},
  {name:'藕花深处亭',x:-31.94,z:81.69,radius:9,desc:'曲桥转折处的方亭名为“藕花深处”，两层屋檐向四角翘起。',note:'这一带是观荷的地方。春日池中只有零星荷叶，盛开的荷花要等到夏天。'},
  {name:'诵芬堂',x:-45.35,z:67.04,radius:15,desc:'沿曲桥走到黄墙黛瓦的诵芬堂，近看窗格和廊柱。',note:'转到堂前，可以看到湖石和“湖阔鱼龙跃，山阴草木香”的楹联。'},
  {name:'鼋头渚刻石',x:-126.56,z:94.33,radius:7,desc:'灯塔旁的刻石两面都有题字。',note:'绕过石碑，找一找“鼋头渚”和“鼋渚春涛”两处题刻。'}
]
const ease=(rate,dt)=>1-Math.exp(-rate*dt)
const smooth=(a,b,rate,dt)=>a+(b-a)*ease(rate,dt)
const advance=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'])
function footShadow(){
  const c=document.createElement('canvas');c.width=c.height=128
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'rgba(18,10,5,.66)');g.addColorStop(.38,'rgba(26,18,9,.31)');g.addColorStop(1,'rgba(33,23,13,0)')
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  const m=new T.Mesh(new T.PlaneGeometry(1.07,.97),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))
  m.renderOrder=1
  return m
}
function buildMiniMap(vector,extra) {
  const canvas=el('radar'),g=canvas.getContext('2d')
  const land=new Path2D(),roads=new Path2D(),houses=new Path2D()
  function path(p,line) {
    p.moveTo(...line[0]);for(let j=1;j<line.length;j++)p.lineTo(...line[j])
  }
  for(const poly of vector.shore)for(const ring of poly)path(land,ring)
  for(const [,points] of vector.paths)path(roads,points)
  for(const line of vector.piers)path(roads,line)
  for(const a of extra||[])path(roads,typeof a[0]==='number'?a[1]:a)
  for(const [,ps] of vector.houses)path(houses,ps)
  return (p,yaw,guide,airborne)=>{
    g.setTransform(1,0,0,1,0,0)
    g.fillStyle='#83b5c0';g.fillRect(0,0,256,256)
    g.translate(128,128);g.save()
    const scale=airborne?.83:2.4
    g.scale(scale,scale);g.translate(-p.x,-p.z)
    g.fillStyle='#accb9b';g.fill(land,'evenodd');g.strokeStyle='#dfe7cf';g.lineWidth=1;g.stroke(land)
    g.strokeStyle='#fff8e1';g.lineWidth=3;g.lineJoin='round';g.stroke(roads)
    g.fillStyle='#728679';g.fill(houses)
    if(guide){
      g.lineWidth=1.65;g.strokeStyle='#ed775b';g.beginPath();path(g,guide);g.stroke()
    }
    g.restore();g.rotate(-yaw)
    g.beginPath();g.moveTo(0,0);g.arc(0,0,58,-2.14,-1.0);g.closePath()
    g.fillStyle='#07534e41';g.fill()
    g.beginPath();g.moveTo(0,-21);g.lineTo(14,15);g.lineTo(0,10);g.lineTo(-14,15);g.closePath()
    g.lineWidth=4;g.strokeStyle='#fff';g.stroke();g.fillStyle='#07534e';g.fill()
  }
}
export function createWalker({camera,canvas,scene,terrain,vector,walkway,avatar,extraPaths,onTurn,fade}){
  const routes=walkRoutes(vector),mini=buildMiniMap(vector,extraPaths)
  const shadow=footShadow(),root=avatar.root
  const keys=new Set(),position=V(),stick={x:0,y:0},target=V(),arm=V()
  const flight=createFlight(position,terrain,walkway,scene),air=flight.state
  scene.add(root,shadow)
  let fastFlight=false,airYaw=0,airPitch=.30,airZoom=1,hover=0
  const controls=[
    ['move-forward','KeyW','ArrowUp'],['move-back','KeyS','ArrowDown'],
    ['move-left','KeyA','ArrowLeft'],['move-right','KeyD','ArrowRight'],
    ['flight-up','KeyE','Space'],['flight-down','KeyQ']
  ].map(([id,...codes],i)=>({button:el(id),codes,vertical:i>=4,held:new Set(),tap:0}))
  let index=0,enabled=false,first=false,running=false,auto=false,way=1,route=null
  let yaw=0,pitch=.16,face=0,zoom=1,speed=0,boom=3.5,phase=0,blocked=0,foot=0
  let pointer=null,joystick=null,lastMap=-1000,distance=0,tipTimer=0
  const headPosition=V(),headRotation=new T.Quaternion(),headAxis=V(),portraitCenter=V()
  let closeup=false,second=null,portraitYaw=0,portraitPitch=0,portraitZoom=1,portraitHeading=0
  let walkLabel=''
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches
  const dialog=()=>el('dialog').open
  function tip(text){
    el('walking-tip').textContent=text;el('walking-tip').hidden=false
    clearTimeout(tipTimer);tipTimer=setTimeout(()=>el('walking-tip').hidden=true,2600)
  }
  function guidance(next) {
    auto=next
    el('follow').setAttribute('aria-pressed',auto)
    el('follow-text').textContent=auto?'停止步行':'自动步行'
    lastMap=-1000
  }
  function switchView(){
    first=!first
    root.visible=enabled&&!first
    shadow.visible=root.visible&&!flight.active
    el('camera-mode').setAttribute('aria-pressed',first)
    el('camera-text').textContent=first?'第三人称':'第一人称'
    if(!flight.active)pitch=first?.045:.16
    tip(first?'第一人称 · 拖动环顾四周':'第三人称 · 拖动转动视角')
  }
  function release(){
    keys.clear();pointer=second=null;joystick=null
    speed=0;stick.x=stick.y=0
    el('knob').style.transform=''
    for(const c of controls){
      c.held.clear();c.tap=0;c.button.classList.remove('held')
    }
    flight.stop()
  }
  function flightUI(){
    const active=flight.active&&enabled
    el('app').classList.toggle('flying',active)
    el('modeWalk').classList.toggle('in-air',flight.active)
    el('travel-label').textContent=flight.active?'飞行游览':'步行游览'
    el('flight').setAttribute('aria-pressed',active)
    el('flight-text').textContent=!active?'喷气起飞':air.phase==='landing'?'降落中':'降落'
    el('flight').title=!active?'喷气背包起飞 F':air.phase==='landing'?'取消降落 F':'安全降落 F'
    el('follow').disabled=el('portrait').disabled=active
    el('sprint').title=active?'切换加速，也可以按住 Shift':'切换跑步，也可以按住 Shift'
    el('sprint').setAttribute('aria-pressed',active?fastFlight:running)
    el('run-text').textContent=active?(fastFlight?'常速':'加速'):(running?'慢走':'跑步')
    if(el('flight-height'))el('flight-height').textContent='距地 '+Math.round(air.altitude)+' 米'
    lastMap=-1000
  }
  function toggleFlight(){
    if(!enabled||dialog())return
    if(closeup)setCloseup(false)
    const result=flight.toggle()
    if(result==='sheltered'){tip('上方有遮挡，请走到开阔处起飞');return}
    if(result==='no-site'){tip('附近无安全落点，请飞到开阔步道上方');return}
    if(result==='takeoff'){
      guidance(false);speed=blocked=hover=0;fastFlight=false
      foot=position.y
      airYaw=yaw;airPitch=first?.14:.33;airZoom=zoom
      tip(matchMedia('(pointer:coarse)').matches?'长按上升或下降调节高度':'E 或空格上升 · Q 下降 · F 降落')
    }else if(result==='diverted')tip('正在移向附近的安全落点')
    else if(result==='resume')tip('已取消降落')
    else tip('正在降落 · 按 F 取消')
    el('walk-sites').hidden=true
    el('walk-switch').setAttribute('aria-expanded',false)
    shadow.visible=false
    flightUI()
  }
  function resetPortrait(){
    portraitYaw=9*Math.PI/180
    portraitPitch=.012
    portraitZoom=1
  }
  function setCloseup(value){
    if(closeup===value||value&&(!enabled||!avatar.head||flight.active))return
    closeup=value
    release()
    root.visible=shadow.visible=enabled&&(closeup||!first)
    el('app').classList.toggle('closeup',closeup)
    el('portrait-controls').hidden=!closeup
    el('walk-sites').hidden=el('walking-tip').hidden=true
    el('walk-switch').setAttribute('aria-expanded',false)
    if(closeup){
      resetPortrait()
      avatar.head.getWorldPosition(portraitCenter)
      headAxis.set(0,0,1).applyQuaternion(avatar.head.getWorldQuaternion(headRotation))
      portraitHeading=Math.atan2(headAxis.x,headAxis.z)
      walkLabel=canvas.getAttribute('aria-label')
      canvas.setAttribute('aria-label','人像特写，拖动旋转，滚轮或双指缩放，按 P 返回步行')
      if(document.activeElement===el('portrait'))el('portrait-exit').focus({preventScroll:true})
    }else if(enabled){
      canvas.setAttribute('aria-label',walkLabel)
      el('portrait').focus({preventScroll:true})
      lastMap=-1000
    }
    if(!closeup)avatar.head.rotation.z=0
  }
  // Follow the idle pose gently. Keep the horizon level and the camera
  // heading independent of the small rotations of the animated head.
  function framePortrait(dt){
    avatar.head.rotation.z=-.055
    avatar.update(dt,0)
    avatar.head.getWorldPosition(headPosition)
    portraitCenter.lerp(headPosition,ease(17,dt))
    const theta=portraitHeading+portraitYaw,cos=Math.cos(portraitPitch)
    const radius=.8,height=Math.max(.367,.238/camera.aspect)*portraitZoom
    const fov=2*Math.atan(height/(2*radius))*180/Math.PI
    if(camera.fov!==fov||camera.near!==.52){
      camera.fov=fov;camera.near=.52;camera.updateProjectionMatrix()
    }
    target.copy(portraitCenter).addScaledVector(headAxis,.019)
    target.y+=.017-.009*portraitZoom
    arm.set(Math.sin(theta)*cos,Math.sin(portraitPitch),Math.cos(theta)*cos)
    camera.position.copy(target).addScaledVector(arm,radius)
    camera.lookAt(target)
  }
  function spawn(i) {
    setCloseup(false)
    flight.reset();flightUI()
    clearTimeout(tipTimer)
    el('walking-tip').hidden=true
    index=i;way=1;route=routes[i];zoom=1;boom=3.5;distance=0;lastMap=-1000
    release();guidance(false);blocked=0
    let [x,z,u,v]=entries[i],y=walkway.surface(x,z)
    // A map revision may introduce a tree or a building at a former spawn.
    for(let k=1;y===null&&k<=120;k++){
      const a=k*2.4,r=.28*Math.sqrt(k)
      x=entries[i][0]+Math.cos(a)*r;z=entries[i][1]+Math.sin(a)*r
      y=walkway.surface(x,z)
    }
    if(y===null)throw new Error('No clear ground near '+places[i].name)
    position.set(x,y,z);foot=y;face=yaw=bearing(u-x,v-z)
    pitch=first?.02:[.124,-.09,-.191,-.235,.085,-.21,-.06,-.055,.06][index]
    root.position.copy(position);root.rotation.y=face
    delete el('nearby').dataset.site
    el('walk-title').textContent=places[i].name
    el('walk-meter').textContent='0 米'
    el('walk-sites').querySelectorAll('button').forEach((b,k)=>b.setAttribute('aria-current',k===i))
    el('walk-sites').hidden=true
    el('walk-switch').setAttribute('aria-expanded',false)
    avatar.update(0,0)
  }
  function show(value){
    enabled=value;release()
    if(!enabled)setCloseup(false)
    root.visible=enabled&&!first
    shadow.visible=root.visible&&!flight.active
    flightUI()
    if(!value){
      clearTimeout(tipTimer)
      el('walking-tip').hidden=true
      guidance(false);fade.value=0
    }
    else {lastMap=-1000;fade.value=1}
  }
  function toggleGuide(){
    if(flight.active){tip('请先降落，再自动步行');return}
    if(auto){guidance(false);return}
    let best=Infinity,nearest=0
    for(let j=0;j<route.length-1;j++){
      const [x,z]=route[j],[u,v]=route[j+1],a=u-x,b=v-z
      const t=clamp(((position.x-x)*a+(position.z-z)*b)/(a*a+b*b||1),0,1)
      const d=Math.hypot(position.x-x-t*a,position.z-z-t*b)
      if(d<best){nearest=j+1;best=d}
    }
    if(best>2.6||Math.hypot(route.at(-1)[0]-position.x,route.at(-1)[1]-position.z)<.4){
      spawn(index);nearest=1
      tip('已回到本段起点')
    }
    way=nearest;guidance(true)
  }
  function toggleSpeed(){
    if(flight.active)fastFlight=!fastFlight
    else running=!running
    flightUI()
  }
  el('follow').onclick=toggleGuide;el('camera-mode').onclick=switchView;el('sprint').onclick=toggleSpeed
  el('portrait').hidden=!avatar.head
  el('portrait').onclick=()=>setCloseup(true)
  el('portrait-exit').onclick=()=>setCloseup(false)
  el('flight').onclick=toggleFlight
  // A short press must survive an entire frame on slower devices. Pointers
  // stay independent so a second finger can climb while the first steers.
  for(const c of controls){
    const {button,held,vertical}=c
    function press(){
      if(!enabled||dialog()||closeup||(vertical&&!flight.active))return false
      if(auto&&!vertical)guidance(false)
      c.tap=vertical?.18:flight.active?.21:.32
      button.classList.add('held')
      return true
    }
    button.onclick=e=>{if(!e.detail)press()}
    button.onpointerdown=e=>{
      if(e.button>0||!press())return
      e.preventDefault();e.stopPropagation?.()
      held.add(e.pointerId)
      button.setPointerCapture(e.pointerId)
    }
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{
      if(!held.delete(e.pointerId))return
      if(e.type==='pointercancel'||e.type==='lostpointercapture')c.tap=0
      button.classList.toggle('held',held.size>0||c.tap>0)
    }
  }
  addEventListener('keydown',e=>{
    if(!enabled||dialog()||e.altKey||e.ctrlKey||e.metaKey)return
    if(e.code==='KeyF'){
      if(!e.repeat)toggleFlight()
      return
    }
    if(e.code==='KeyP'){
      if(flight.active){if(!e.repeat)tip('请先降落，再查看人像');return}
      if(!e.repeat)setCloseup(!closeup)
      return
    }
    if(closeup){
      if(e.repeat)return
      if(e.code==='Escape'||e.code==='KeyV'){setCloseup(false);return}
      if(!advance.has(e.code))return
      setCloseup(false)
    }
    if(advance.has(e.code)) {
      e.preventDefault();if(auto)guidance(false)
    }
    if(flight.active&&(e.code==='Space'||e.code==='KeyQ'||e.code==='KeyE'))e.preventDefault()
    keys.add(e.code)
    if(!e.repeat&&e.code==='KeyV')switchView()
    if(!e.repeat&&e.code==='KeyR')toggleGuide()
  })
  addEventListener('keyup',e=>keys.delete(e.code))
  addEventListener('blur',release);document.addEventListener('visibilitychange',release)
  canvas.addEventListener('pointerdown',e=>{
    if(!enabled||dialog()||pointer&&(second||!closeup&&!flight.active))return
    const p={id:e.pointerId,x:e.clientX,y:e.clientY}
    if(pointer)second=p
    else pointer=p
    canvas.setPointerCapture(e.pointerId);el('walk-sites').hidden=true;el('walk-switch').setAttribute('aria-expanded',false)
  })
  const pinchDistance=()=>Math.max(10,Math.hypot(pointer.x-second.x,pointer.y-second.y))
  canvas.addEventListener('pointermove',e=>{
    if(!enabled||!pointer)return
    if(second){
      const p=e.pointerId===pointer.id?pointer:e.pointerId===second.id?second:null
      if(!p)return
      const previous=pinchDistance()
      p.x=e.clientX;p.y=e.clientY
      zoomBy(previous/pinchDistance())
      return
    }
    if(e.pointerId!==pointer.id)return
    const s=4/Math.max(620,innerWidth)
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y
    if(closeup){
      portraitYaw=clamp(portraitYaw-dx*4/Math.max(380,Math.min(innerWidth,innerHeight*1.6)),-1.86,1.86)
      portraitPitch=clamp(portraitPitch+dy*1.5/innerHeight,-.36,.48)
    }else if(flight.active){
      airYaw-=dx*s
      airPitch=clamp(airPitch+dy*s,-.91,1.39)
    }else{
      yaw-=dx*s;pitch=clamp(pitch+dy*s,-.77,1.05)
    }
    pointer.x=e.clientX;pointer.y=e.clientY
  })
  canvas.addEventListener('lostpointercapture',e=>{
    if(e.pointerId===pointer?.id){pointer=second;second=null}
    else if(e.pointerId===second?.id)second=null
  })
  function zoomBy(f){
    if(closeup)portraitZoom=clamp(portraitZoom*f,.30,1.82)
    else if(flight.active)airZoom=clamp(airZoom*f,.62,1.9)
    else zoom=clamp(zoom*f,.65,1.63)
  }
  canvas.addEventListener('wheel',e=>{if(enabled){e.preventDefault();zoomBy(Math.exp(e.deltaY*.0008))}},{passive:false})
  const base=el('joystick')
  function analog(e){
    if(e.pointerId!==joystick)return
    const b=base.getBoundingClientRect(),x=e.clientX-b.x-b.width*.5,y=e.clientY-b.y-b.height*.5
    const radius=b.width*.34,scale=Math.max(radius,Math.hypot(x,y))
    stick.x=x/scale;stick.y=y/scale
    el('knob').style.transform='translate('+stick.x*radius+'px,'+stick.y*radius+'px)'
  }
  base.onpointerdown=e=>{
    if(!enabled||closeup||dialog()||joystick!==null||e.button>0)return
    guidance(false);joystick=e.pointerId;base.setPointerCapture(joystick);analog(e)
  }
  base.onpointermove=analog
  base.onpointerup=base.onpointercancel=base.onlostpointercapture=e=>{
    if(joystick!==e.pointerId)return
    joystick=null;stick.x=stick.y=0;el('knob').style.transform=''
  }
  const down=(...codes)=>codes.some(c=>keys.has(c))?1:0
  function pressed(i,dt,axis=0){
    const c=controls[i]
    const active=c.held.size>0||c.tap>0||!!down(...c.codes)
    // Queue altitude taps until the launch animation hands over control.
    if(!c.vertical||air.phase==='cruise')c.tap=Math.max(0,c.tap-dt)
    c.button.classList.toggle('held',active||axis>.32)
    return Number(active)
  }
  function horizontal(dt){
    const ahead=pressed(0,dt,-stick.y)-pressed(1,dt,stick.y)-stick.y
    const side=pressed(3,dt,stick.x)-pressed(2,dt,-stick.x)+stick.x
    return {ahead,side}
  }
  function airborne(dt){
    const up=pressed(4,dt),descend=pressed(5,dt)
    yaw=smooth(yaw,airYaw,16,dt)
    pitch=smooth(pitch,airPitch,13,dt)
    zoom=smooth(zoom,airZoom,11,dt)
    const {side,ahead}=horizontal(dt)
    const dx=Math.cos(yaw)*side-Math.sin(yaw)*ahead,dz=-Math.cos(yaw)*ahead-Math.sin(yaw)*side
    const x=position.x,z=position.z
    flight.update(dt,{dx,dz,rise:Number(up)-Number(descend),fast:fastFlight||down('ShiftLeft','ShiftRight')})
    if(air.speed>.28)face+=deltaAngle(face,bearing(position.x-x,position.z-z))*ease(9,dt)
    foot=position.y
    hover+=dt
    root.position.copy(position)
    if(!reduced)root.position.y+=Math.sin(hover*1.9)*.043*air.blend*(1-air.speed/18)
    root.rotation.y=face
    avatar.update(dt,0,air)
    if(!flight.active){
      release()
      flightUI()
      pitch=clamp(pitch,-.77,1.05)
      zoom=clamp(zoom,.65,1.63)
      tip('已安全降落')
      step(0)
    }
  }
  function step(dt){
    const {side,ahead}=horizontal(dt)
    let dx=Math.cos(yaw)*side-Math.sin(yaw)*ahead,dz=-Math.cos(yaw)*ahead-Math.sin(yaw)*side
    if(auto){
      while(way<route.length&&Math.hypot(route[way][0]-position.x,route[way][1]-position.z)<.26)way++
      if(way===route.length){guidance(false);tip('这段路线已走完，可自由探索')}
      else {
        dx=route[way][0]-position.x;dz=route[way][1]-position.z
        if(!pointer)yaw+=deltaAngle(yaw,bearing(dx,dz))*ease(3.6,dt)
      }
    }
    const mag=Math.hypot(dx,dz),fast=running||down('ShiftLeft','ShiftRight')
    const walking=mag>.075
    const goal=walking?(fast?3.32:1.48)*(auto?1:Math.min(mag,1)):0
    speed=smooth(speed,goal,walking?10:17,dt)
    if(walking)face+=deltaAngle(face,bearing(dx,dz))*ease(16,dt)
    const travel=walking?Math.min(speed*dt,mag):0
    const moved=travel?walkway.move(position,travel*dx/mag,travel*dz/mag):0
    distance+=moved
    if(walking&&moved<travel*.1)blocked+=dt;else blocked=0
    if(blocked>.58){
      if(auto)guidance(false)
      tip('前方无法通行，试试沿步道转向');blocked=-3
    }
    phase+=moved*4.87;foot=smooth(foot,position.y,33,dt)
    root.position.set(position.x,foot,position.z);root.rotation.y=face
    avatar.update(dt,walking&&blocked<=0?Math.min(speed,moved/Math.max(.001,dt)) :0)
    shadow.position.set(position.x,position.y+.025,position.z)
    const surface=walkway.surface
    const dyX=(surface(position.x+.23,position.z)??position.y)-(surface(position.x-.23,position.z)??position.y)
    const dyZ=(surface(position.x,position.z+.23)??position.y)-(surface(position.x,position.z-.23)??position.y)
    shadow.quaternion.setFromUnitVectors(V(0,0,1),V(-dyX,.46,-dyZ).normalize())
  }
  function update(dt,now) {
    if(closeup){framePortrait(dt);return}
    if(!dialog()){
      if(flight.active)airborne(dt)
      else step(dt)
    }
    const flying=flight.active,b=air.blend,effort=air.speed/18
    const portrait=camera.aspect<.9
    const high=[1,2,3,5].includes(index)
    const standing=first?clamp((portrait?79:68)*zoom,45,96):high?76:portrait?66:58
    const fov=standing+b*((first?standing:portrait?69:61)-standing+(reduced?0:5*effort))
    if(camera.fov!==fov||camera.near!==.065){camera.fov=fov;camera.near=.065;camera.updateProjectionMatrix()}
    const sn=Math.sin(yaw),cs=Math.cos(yaw)
    if(first) {
      const bob=reduced?0:Math.sin(phase)*Math.min(.02,speed*.012)
      const forward=.56*b
      camera.position.set(position.x-sn*forward,foot+1.61-.36*b+bob,position.z-cs*forward)
      camera.rotation.set(-pitch,yaw,reduced?0:-air.bank*.1,'YXZ')
    }else{
      const length=((portrait?3.67:3.95)+b*(1.55+.6*effort))*zoom
      const shoulder=(portrait?(index===6||index===7?.59:.29):high?.67:.82)*Math.min(1,zoom)
        *clamp((Math.hypot(position.x-25,position.z+51.86)-2.7)/4.4,0,1)
        *(1-.82*b)
      target.set(position.x+cs*shoulder,foot+(high?1.35:1.14)*(1-b)+1.05*b,position.z-sn*shoulder)
      arm.set(sn*Math.cos(pitch),Math.sin(pitch),cs*Math.cos(pitch))
      let max=length
      for(let d=.4;d<=length;d+=.16){
        const x=target.x+d*arm.x,z=target.z+d*arm.z
        const floor=flying?flight.cameraFloor(x,z):bridgeSurface(x,z)?.y??terrain.height(x,z)
        if(!flying&&walkway.occupied(x,z,.1,true)||floor+.24>target.y+arm.y*d){max=Math.max(.58,d-.19);break}
      }
      boom=max<boom?max:smooth(boom,max,5,dt)
      camera.position.copy(target).addScaledVector(arm,boom)
      camera.position.y=Math.max(camera.position.y,terrain.height(camera.position.x,camera.position.z)+.34,.34)
      camera.lookAt(target)
      root.visible=boom>.91
      shadow.visible=root.visible&&!flying
    }
    onTurn(yaw*180/Math.PI)
    if(now-lastMap>100) {
      lastMap=now
      mini(position,yaw,auto?route:null,flying)
      if(flying&&el('flight-height'))el('flight-height').textContent='距地 '+Math.round(air.altitude)+' 米'
      let best=Infinity,near=-1
      for(const [i,p] of nearbySites.entries()){
        const d=Math.hypot(position.x-p.x,position.z-p.z)
        if(d<=p.radius&&d<best){near=i;best=d}
      }
      const card=el('nearby')
      if(card.dataset.site!==String(near)){
        card.dataset.site=near
        card.hidden=near<0
        if(near>=0)el('nearby-label').textContent=near===index?'附近景点介绍':'附近 · '+nearbySites[near].name
      }
      el('walk-meter').textContent=Math.round(distance)+' 米'
      el('radar').setAttribute('aria-label',flying?'飞行位置 · 距地 '+Math.round(air.altitude)+' 米':'漫步位置 · 已行走 '+Math.round(distance)+' 米')
    }
  }
  spawn(0);show(false)
  return {spawn,show,release,update,zoomBy,setCloseup,resetPortrait,toggleFlight,north(){yaw=airYaw=0},
    get flying(){return flight.active},get flight(){return air},
    get closeup(){return closeup},get head(){return avatar.head},
    get position(){return position},get index(){return index}}
}
