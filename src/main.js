import {createIcons,Box,Map,LocateFixed,Plus,Minus,RotateCcw,X,Info,ChevronRight,ChevronLeft,CircleHelp,createElement,Play,Pause,Minimize,Maximize} from 'lucide'
import {initWorld} from './world.js'
import {chart} from './map.js'
import {readTerrain,places,locate,unproject} from './geo.js'
import {nearbySites} from './walk.js'
import {Footprints,Route,Rabbit,Eye,ScanFace,ChevronDown,ChevronUp,Rocket,PlaneLanding,ArrowLeft,ArrowRight,Grip,ArrowUp,ArrowDown,MoveVertical,Wind} from 'lucide'
import './walk.css'
const $=id=>document.getElementById(id)
createIcons({icons:{Footprints,Route,Rabbit,Eye,ScanFace,Rocket,PlaneLanding,ArrowLeft,ArrowRight,Grip,ArrowUp,ArrowDown,MoveVertical,Wind,
  ChevronDown,ChevronUp,Box,Map,LocateFixed,Plus,Minus,RotateCcw,X,Info,ChevronRight,ChevronLeft,CircleHelp,Play,Maximize}})
const count=places.length,fmt=n=>String(n).padStart(2,'0')
let current=0,isMap=false,walking=false,world,map,tour=null,gps=null,fix=null,generation=0
const thumbs=places.map((p,i)=>{
  const el=document.createElement('button')
  el.className='thumb';el.textContent=p.name
  el.style.backgroundImage='url("./views/'+i+'.jpg")'
  el.onclick=()=>go(i)
  $('track').append(el);return el
})
for(const [i,p] of places.entries()){
  const b=document.createElement('button')
  b.textContent=p.name;b.onclick=()=>go(i,true)
  $('walk-sites').append(b)
}
$('walk-switch').onclick=()=>{
  $('walk-sites').hidden=!$('walk-sites').hidden
  $('walk-switch').setAttribute('aria-expanded',!$('walk-sites').hidden)
}
function stop(){
  clearInterval(tour);tour=null
  $('play').replaceChildren(createElement(Play),'自动漫游')
}
function revealThumb(instant){
  const track=$('track'),box=track.getBoundingClientRect(),item=thumbs[current].getBoundingClientRect()
  if(!box.width)return
  const dx=item.left<box.left+5?item.left-box.left-6:item.right>box.right-5?item.right-box.right+6:0
  if(dx)track.scrollBy({left:dx,behavior:instant?'instant':'smooth'})
}
function go(i,instant=false,loop=false) {
  if(!loop)stop()
  current=(i+count)%count
  const p=places[current]
  $('number').textContent=fmt(current+1)
  $('counter').textContent=fmt(current+1)+' / '+fmt(count)
  $('area').textContent=p.category
  $('title').textContent=p.name;$('summary').textContent=p.desc
  thumbs.forEach((el,k)=>el.setAttribute('aria-current',k===current))
  if(!walking)revealThumb(instant)
  world?.focus(current,instant)
}
function mode(v,walk=walking){
  isMap=v;walking=walk&&!!world?.walker;stop()
  const onFoot=walking&&!v
  $('walk-ui').hidden=!onFoot
  $('app').classList.toggle('walking',onFoot)
  $('app').classList.toggle('map-mode',v)
  $('mode2').setAttribute('aria-pressed',v);$('mode3').setAttribute('aria-pressed',!v&&!onFoot)
  $('modeWalk').setAttribute('aria-pressed',onFoot)
  $('world').setAttribute('aria-label',onFoot?'步行与飞行游览，WASD 或方向键移动，拖动转向，F 起飞或降落，空格或 E 上升，Q 下降，V 切换视角':'鼋头渚三维场景，拖动旋转，滚轮缩放，右键拖动平移')
  $('world').hidden=v;$('map').hidden=!v
  world?.setWalking(onFoot,current)
  if(!v&&!onFoot)revealThumb(true)
  map.avatar(walking?world.walker.position:null)
  world?.setActive(!v);map.show(v,current)
}
$('mode2').onclick=()=>{mode(true);map.reset()}
$('mode3').onclick=()=>{if(world)mode(false,false)}
$('modeWalk').onclick=()=>{if(world?.walker)mode(false,true)}
$('radar-link').onclick=()=>{mode(true);map.centerAvatar()}
$('north').onclick=()=>world.north()
$('prev').onclick=()=>go(current-1)
$('next').onclick=()=>go(current+1)
$('closer').onclick=()=>isMap?map.zoom(1.5):world.nudge(.71)
$('farther').onclick=()=>isMap?map.zoom(1/1.5):world.nudge(1.4)
$('reset').onclick=()=>isMap?map.reset():world?.walker?.closeup?world.walker.resetPortrait():go(current)
$('play').onclick=()=>{
  if(tour)return stop()
  $('play').replaceChildren(createElement(Pause),'暂停漫游')
  tour=setInterval(()=>go(current+1,false,true),8500)
}
if(!document.fullscreenEnabled)$('full').hidden=true
$('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()}catch{notice('当前浏览器不支持全屏显示')}
}
document.onfullscreenchange=()=>{
  $('full').replaceChildren(createElement(document.fullscreenElement?Minimize:Maximize))
  $('full').title=document.fullscreenElement?'退出全屏':'全屏'
}
document.onkeydown=e=>{
  if($('dialog').open||isMap||!world)return
  if(walking){
    if(e.key==='Escape'&&!world.walker.closeup&&!e.repeat){
      if(!$('walk-sites').hidden)$('walk-switch').click()
      else mode(false,false)
    }
    return
  }
  if(e.key==='ArrowLeft')go(current-1)
  if(e.key==='ArrowRight')go(current+1)
  if(e.key==='Escape')stop()
}
function dialog(html) {
  stop();world?.walker?.release();$('content').innerHTML=html;$('dialog').showModal()
}
$('close').onclick=()=>$('dialog').close()
$('nearby').onclick=()=>{
  const p=nearbySites[Number($('nearby').dataset.site)]
  if(p)dialog('<h3>'+p.name+'</h3><p>'+p.desc+'</p><p>'+p.note+'</p>')
}
$('detail').onclick=()=>{
  const p=places[current], [lng,lat]=unproject(p.x,p.z)
  dialog('<h3>'+p.name+'</h3><p>'+p.desc+'</p><p>'+p.note+'</p><p>模型参考点　'+lat.toFixed(5)+'° N　'+lng.toFixed(5)+'° E</p>')
}
$('help').onclick=()=>dialog(`<h3>云游指南</h3>
  <p><b>步行游览</b>　点按左下方向按钮小步移动，按住可持续前进。也能拖动中央摇杆，或使用 WASD 和方向键。拖动画面转向，按 V 切换第一、第三人称。按住 Shift 跑步，按 R 自动步行，再按 R 或手动行走可接管方向。</p>
  <p><b>空中游览</b>　在步行界面找到开阔处，点“喷气起飞”或按 F 启动背包。用方向按钮、摇杆或键盘水平移动，长按“上升”或“下降”调节高度。键盘按住空格或 E 上升，按住 Q 下降，按住 Shift 加速。小地图旁显示距地高度。</p>
  <p>点“降落”或按 F 返回地面。人物会寻找附近的安全落点，降落途中可再按 F 取消。</p>
  <p>步行时点“人像”或按 P 可近看人物。拖动查看侧脸，用滚轮或双指缩放。按 P、V 或 Esc 回到原来的视角，也可按 W 直接继续走。</p>
  <p>点小地图旁的景点名称可切换步行起点。小地图的箭头表示视线方向，点开后可查看红色的虚拟游客和蓝色的设备位置。沿途靠近景点时可点“附近”查看介绍。漫步路线仅供体验。</p>
  <p>在 3D 云游中拖动旋转，滚轮或双指缩放，右键或双指拖动平移。点击指南针朝北，回转箭头恢复当前景点。用左右方向键切换景点。</p>
  <p>在地图中点选地标可进入相应场景。“我的位置”使用浏览器定位，蓝圈表示设备报告的误差半径。位置只在当前页面处理，关闭定位提示即停止跟踪。</p>
  <p>本项目是春季景观模拟，建筑、植被、岸线与实地可能有差异。地图仅供游览参考，请遵循现场标识。</p>
  <p>地图数据 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap 贡献者</a>（ODbL）<br>高程来自 Copernicus DEM GLO-30<br>人物与动作来自 Microsoft Rocketbox（MIT）<br>天空、步道与岩石来自 Poly Haven，枝叶贴图由 AI 生成<br><a href="./sources.txt" target="_blank" rel="noopener">资料来源与许可说明</a></p>`)
function notice(text,note='',show=false){
  $('notice').hidden=false;$('center').hidden=!show
  const small=document.createElement('small');small.textContent=note
  $('message').replaceChildren(text,small)
}
function endGPS() {
  generation++
  if(gps!==null)navigator.geolocation.clearWatch(gps)
  gps=null;fix=null;world?.locate(null);map?.update(null)
  $('notice').hidden=true
}
$('dismiss').onclick=endGPS
$('center').onclick=()=>{
  if(!fix?.covered)return
  stop()
  if(isMap)map.update(fix,true)
  else {mode(false,false);world.visit(fix.x,fix.z,Math.max(80,Math.min(fix.accuracy*2,600)))}
}
$('locate').onclick=()=>{
  stop()
  if(!window.isSecureContext)return notice('定位需要安全连接','请通过 HTTPS 或本机 localhost 打开。')
  if(!navigator.geolocation)return notice('此浏览器不支持定位','可切换至景区地图手动查找景点。')
  endGPS();notice('正在获取位置…','请允许浏览器使用设备位置。')
  let first=true
  const session=generation
  gps=navigator.geolocation.watchPosition(({coords})=>{
    if(session!==generation)return
    const entered=!fix?.covered
    fix=locate(coords)
    const {accuracy,covered,nearest,latitude,longitude}=fix
    world?.locate(fix)
    if((first||entered)&&covered)mode(true)
    map.update(fix,first||entered);first=false
    const d=nearest.d>1000?(nearest.d/1000).toFixed(1)+' 公里':Math.round(nearest.d)+' 米'
    const label=covered?(nearest.d<6?'您在'+nearest.name+'附近':'距'+nearest.name+'约 '+d):'当前位置在景区模型范围外'
    notice(label,'定位精度约 ±'+Math.ceil(accuracy)+' 米 · '+latitude.toFixed(5)+'°, '+longitude.toFixed(5)+'°'+(accuracy>100?'，误差较大':''),covered)
  },e=>{
    if(session!==generation)return
    if(e.code===1)endGPS()
    else {
      world?.locate(null);map.update(null)
    }
    notice(['','未获定位权限','暂时无法获取位置','定位超时'][e.code]||'定位失败',e.code===1?'在浏览器中允许此网站访问位置后重试。':'正在重新获取位置。请检查设备定位是否开启，或移至空旷处。')
  },{enableHighAccuracy:true,timeout:15000,maximumAge:6000})
}
async function main(){
  const [buffer,vector]=await Promise.all([fetch('./data/relief.bin').then(r=>r.arrayBuffer()),fetch('./data/park.json').then(r=>r.json())])
  const terrain=readTerrain(buffer)
  map=chart($('chart'),$('pins'),terrain,vector,i=>{if(world){mode(false);go(i,true)}else{go(i,true);$('detail').click()}})
  try{
    world=await initWorld($('world'),terrain,vector,a=>$('needle').style.transform='rotate('+a+'deg)',stop)
    go(0,true)
    if(world.walker){
      mode(false,true)
      const query=new URLSearchParams(location.search)
      if(query.get('portrait')==='1')world.walker.setCloseup(true)
      else if(query.get('flight')==='1')world.walker.toggleFlight()
    }
    else {$('modeWalk').disabled=true;notice('人物模型载入失败','可以继续使用 3D 云游和景区地图。')}
    requestAnimationFrame(()=>$('loading').hidden=true)
  }catch(error){
    console.error(error);mode(true,false);$('mode3').disabled=$('modeWalk').disabled=true;$('loading').hidden=true
    notice('三维场景载入失败','请检查 WebGL 2 和硬件加速是否可用，刷新后重试。')
  }
}
main().catch(e=>{console.error(e);$('loading').hidden=true;notice('地图资源加载失败','请检查网络连接并刷新页面。')})
