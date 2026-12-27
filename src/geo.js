// WGS84, local east / south in metres. Keep in sync with scripts/terrain.py.
export const origin = [120.211785, 31.528573]
export const project = (lng, lat) => [(lng - origin[0]) * 94970, (origin[1] - lat) * 110880]
export const unproject = (x,z) => [origin[0] + x/94970, origin[1] - z/110880]
export const clamp = (v,lo,hi) => Math.max(lo,Math.min(v,hi))
export const places = [
  {name:'长春桥', x:0,z:0, look:[0,2.34,0],eye:[20.8,2.42,8.6], category:'鼋渚春涛',
    desc:'春日里，樱花沿湖堤盛开，石拱与倒影合成一轮满月。', note:'长春桥建于 1936 年。桥西是太湖，桥东是内湖，涵万轩与绛雪轩隔水相望。'},
  {name:'鼋头渚灯塔',x:-133,z:90,look:[-133,7.8,90],eye:[-161,9,71],category:'鼋渚春涛',
    desc:'重檐灯塔立在湖岬尽头，脚下是太湖浪涛拍打的岩岸。',note:'这一带的岩石伸入湖中，形似巨鼋昂首，也是鼋头渚得名的缘由。'},
  {name:'樱花谷',x:739,z:82,look:[739,22,82],eye:[689,33,117],category:'赏樱楼',
    desc:'沿着山谷的花海登上赏樱楼，越过层层飞檐远望湖山。',note:'赏樱楼位于樱花谷内。这里展示的是春季花期，实际花况会随气温和天气变化。'},
  {name:'鹿顶山',x:1126,z:166,look:[1126,100,166],eye:[1174,117,136],category:'鹿顶迎晖',
    desc:'舒天阁俯瞰太湖与蠡湖，远处的水岸在晨雾中层层展开。',note:'舒天阁高约 24 米，八角三层，四重檐。转向西南，可以俯看太湖水面。'},
  {name:'游船码头',x:77,z:-132,look:[71,4,-132],eye:[25,24,-191],category:'太湖水路',
    desc:'走到半岛北岸，在这里乘船穿过开阔的湖面，前往太湖仙岛。',note:'地图中的虚线表示游船航线。现场班次、停航信息和登船位置请以景区公告为准。'},
  {name:'太湖仙岛',x:-2257,z:1194,look:[-2257,31,1194],eye:[-2050,168,1490],category:'三山岛',
    desc:'三座小岛散落在太湖中，林梢之上的朱红楼阁遥望着半岛。',note:'太湖仙岛又名三山岛。缩小画面，可以看到北侧码头和连接两座小岛的桥。'},
  {name:'太湖佳绝处',x:25,z:-51.86,look:[25,4.25,-52],eye:[40,6,-58],category:'长春桥北',
    desc:'穿过灰瓦白墙的门洞，沿长堤向南，便是长春桥。',note:'留意门额上自右向左排列的题字。临水的涵万轩在门楼东南侧。'},
  {name:'具区胜境',x:-5.64,z:69.8,look:[-5.64,4.7,69.8],eye:[9.6,5.6,66.6],category:'清芬屿东',
    desc:'朱柱托起琉璃瓦顶，透过牌坊便能望见湖上曲桥。',note:'具区是太湖古称。循小桥向西行，可以经过藕花深处亭和诵芬堂。'},
  {name:'清芬屿',x:-32,z:81.7,look:[-37,4.5,74],eye:[-19,9.5,67],category:'曲桥荷池',
    desc:'曲桥在池上折转，藕花深处亭与诵芬堂分立两旁。',note:'沿桥西行，透过石栏可以看到池中的荷叶。这里展示春日景色，盛荷要等到夏日。'}
]
export const extra = [
  ['广福寺',120.214442,31.526197],['江南兰苑',120.216419,31.528575],['花菖蒲苑',120.223558,31.523525],
  ['苍鹰渚',120.217369,31.522002],['仙岛码头',120.18841,31.521726],['七桅古船',120.211587,31.52837],
  ['友谊亭',120.219892,31.52665],['飞云阁',120.212382,31.526596],['二泉桥',120.217017,31.53251],
].map(([name,lng,lat])=>{ const [x,z]=project(lng,lat);return {name,x,z} })
export function locate({longitude,latitude,accuracy}) {
  const [x,z]=project(longitude,latitude)
  const nearest=[...places,...extra].map(p=>({...p,d:Math.hypot(x-p.x,z-p.z)})).sort((a,b)=>a.d-b.d)[0]
  const covered=x>=-2750 && x<=2420 && z>=-740 && z<=1550
  return {x,z,accuracy,covered,nearest,longitude,latitude}
}
export function readTerrain(buffer) {
  const [nx,nz]=new Uint32Array(buffer,0,2)
  const xs=new Float32Array(buffer,8,nx), zs=new Float32Array(buffer,8+nx*4,nz)
  const data=new Int16Array(buffer,8+(nx+nz)*4)
  const find=(a,v)=>{
    let lo=0,hi=a.length-1
    while(hi-lo>1) { const k=(hi+lo)>>1; if(v<a[k])hi=k;else lo=k }
    return lo
  }
  function height(x,z) {
    if (x<xs[0]||x>xs[nx-1]||z<zs[0]||z>zs[nz-1])return -5
    const i=find(xs,x),j=find(zs,z),k=i+j*nx
    const u=(x-xs[i])/(xs[i+1]-xs[i]),v=(z-zs[j])/(zs[j+1]-zs[j])
    return ((1-v)*((1-u)*data[k]+u*data[k+1])+v*((1-u)*data[k+nx]+u*data[k+nx+1]))*.01
  }
  // The visible grid is triangulated along its north-east to south-west diagonal.
  function surface(x,z) {
    if(x<xs[0]||x>xs[nx-1]||z<zs[0]||z>zs[nz-1])return -5
    const i=find(xs,x),j=find(zs,z),k=i+nx*j
    const u=(x-xs[i])/(xs[i+1]-xs[i]),v=(z-zs[j])/(zs[j+1]-zs[j])
    return .01*(u+v<=1 ? data[k]*(1-u-v)+data[k+1]*u+data[k+nx]*v :
      data[k+nx+1]*(u+v-1)+data[k+1]*(1-v)+data[k+nx]*(1-u))
  }
  return {xs,zs,nx,nz,data,height,surface}
}
