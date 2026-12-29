// Dimensions in the eye-centred scan frame, in millimetres. A cut controls
// both the mass seen at a distance and the locks seen close to the camera.
// Entries are indexed by staff number, independent of seating and clothing.
//                       part, fringe end, crown, temple, waviness
const cuts={
  2:['brush', 23,46,106,-4,.42], 3:['curtain', 4,22,118, 1,.42],
  5:['fringe',24,17,109, 1,.50], 8:['quiff',  26,61,117,-3,.27],
  9:['sweep', 27,27,113,-2,.19],13:['wave',   -8,24,114, 2,.97],
 15:['sweep', 18,19,116, 0,.52],16:['sweep',  27,33,108,-4,.34],
 18:['fringe',-8,20,108, 0,.23],20:['curtain',11,32,122, 3,.26],
 22:['wave',  29,24,116, 1,.74],24:['crop',   -8,32,102,-4,.79],
 26:['quiff', -11,49,111, 0,.34],28:['curtain',-16,19,115, 3,.71],
 30:['sweep', 37,38,106,-5,.28],33:['brush',  23,55,109,-1,.13],
 35:['curtain',-4,18,118, 2,.53],38:['sweep', 31,30,121,-3,.39],
 39:['buzz',   1,54,100,-4,.12],41:['wave',    4,28,116, 1,.78],
 43:['fringe',18,26,109, 2,.52],45:['curtain',15,23,113, 0,.14],
 46:['wave',  16,43,121, 1,.87],48:['sweep',  23,20,112, 1,.64],
 50:['sweep',  34,39,117,-2,.36],52:['fringe',-21,17,115, 3,.76],
 54:['sweep',  36,24,113,-2,.73],56:['buzz',   9,46,103,-2,.19],
 58:['wave',  -6,29,125, 3,.88],60:['curtain', 3,27,109,-1,.35]
}
const cutFor=id=>cuts[id+1]||cuts[9]
const {abs,sin,cos,sign,PI}=Math
const mix=(a,b,t)=>a+(b-a)*t
const bell=x=>Math.exp(-x*x)
const ramp=(x,a,b)=>{
 const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
 return t*t*(3-2*t)
}

// Fit in rest coordinates. Blend the new line through the underlying
// forehead so roots and skin agree even at the small LOD without cards.
export function fitMaleHair(base,p,id){
 const [kind,part,end,height,trim,wave]=cutFor(id)
 const ref=base.levels[2].attributes.position
 const buzz=kind==='buzz',compact=buzz||kind==='crop'||kind==='brush',high=kind==='quiff',split=kind==='curtain'
 const phase=id*2.38
 const power=buzz?2.26:compact?2.37:high?2.68:2.61
 const dx=(part-31)*(split?.44:compact?.015:.22)
 const bulk=buzz?-8:compact?-4:high?2:split?7:4
 for(let i=0;i<p.count;i++){
  const x=ref.getX(i),y=ref.getY(i),z=ref.getZ(i)
  if(y< -32)continue
  const r=abs(x),s=sign(x),side=ramp(r,45,75)
  const top=ramp(y,29,104),temple=ramp(y,-1,49)
  const front=ramp(z,16,76)
  const band=front*(1-ramp(r,40,64))
  const fillet=bell((x-32)/14)
  const mass=wave*(1.44*sin(x*.19+z*.053+phase)+1.04*cos(x*.37-z*.107)+.53*sin(x*.51+z*.309))
  let X=p.getX(i),Y=p.getY(i),Z=p.getZ(i)
  const spread=front*bell((y-67)/49)*ramp(y,14,53)
  // Suppress the original notch on the right when the part moves.
  X+=dx*spread*bell((x-24)/48)
  X+=s*side*temple*(trim+.62*mass)
  const sweep=split?4*bell((x+33)/26)+7*bell((x-45)/18)-8*bell((x-13)/15):
    high?5*bell((x+sign(part)*30)/26)+1.4*bell((x-sign(part)*40)/19)-2.5*bell((x-part)/18):
    compact?2*bell((x-35)/17):3*bell((x+32)/19)
  const crest=y+(height-121+sweep+mass)*ramp(y,30,116)
  Y=mix(Y,crest,.83*top)
  const scanLine=55+.23*x-11*ramp(r,30,55)
  const strand=x-part
  const edge=split?end+10+18*bell(strand/19):
    kind==='sweep'?end+14+.25*(x+29):
    kind==='wave'?end+14+wave*4*sin(.143*x+phase):
    compact?end+7-r*r*.002:end+8
  const root=Math.min(high?67:62,Math.max(36,edge))
  const weight=band*ramp(y,16,48)*(1-ramp(y,56,92))
  Y=mix(Y,y+(root-scanLine)+mass,weight*.88)
  Z+=spread*(bulk+fillet*(compact?2:5)+mass)
  // Fit a continuous crown over the scanned part. Vary width, crown
  // height and projection independently to control the silhouette.
  if(y>22){
   const shape=ramp(y,22,75),u=x*.045+phase
   const w=80+trim+(high?3:0)+.8*sin(u)+.75*mass
   const H=height-16+sweep+mass
   const d=107+bulk*.75+mass
   const a=x/w,b=(y-16)/105,c=(z+6)/107
   const radial=(abs(a)**power+abs(b)**power+abs(c)**power)**(-1/power)
   const layer=shape*(split?.84:kind==='sweep'?.56:.87)
   X=mix(X,x*radial+.5*dx*spread*bell((x-24)/48),layer)
   const peak=16+b*H*radial
   Y=mix(Y,peak+weight*(root-scanLine),layer)
   Z=mix(Z,c*d*radial-6,layer)
   if(high)X-=top*(part*.19+2*sign(part))
   if(high||buzz){
    const panel=band*ramp(y,25,47)*(1-ramp(y,60,86))
    const curve=96-.0058*x*x-.0019*(Y-14)**2
    const round=buzz?(part>5?.0042:.009)*Math.max(0,Y-34)**2:.0015*Math.max(0,Y-41)**2
    Z=mix(Z,curve-round,panel*(buzz?.96:.83))
   }
  }
  // Slightly change the length of the tapered sideburns without shifting ears.
  const burn=side*ramp(z,9,28)*(1-ramp(z,42,54))*bell((y+15)/17)
  Y+=burn*(compact?5:trim<0?1:-2)
  p.setXYZ(i,X,Y,Z)
 }
}

// Reuse the near/medium strand batch and its fibre texture. Each guide grows
// two finer, offset hairs. Ribbons hug the fitted depth field, including when
// a different skull width or a mirrored stance is selected.
export function maleFringe(id,depth,rnd,points,uv,colors,indices){
 const [kind,part,end,,,wave]=cutFor(id)
 const buzz=kind==='buzz',compact=buzz||kind==='crop'||kind==='brush',high=kind==='quiff'
 const count=buzz?17:compact?25:35,steps=13,phase=id*2.38
 for(let i=0;i<count;i++){
  const t=(i+.5+.5*(rnd()-.5))/count
  let x1=116*t-58
  const side=sign(x1-part),d=abs(x1-part)
  let y1=end+9*(rnd()-.5)+wave*3*sin(.17*x1+phase),x0=x1,arc=3,bend=0
  switch(kind){
   case 'curtain':
    x1+=side*8*(1-ramp(d,0,44))
    y1+=21*bell(d/14)+4*bell((d-49)/10)
    x0=part+side*(4+d*.24)
    bend=side*(9+6*rnd())
    arc=5
    break
   case 'sweep':
    y1+=Math.min(24,.38*(x1+50))+5*bell(d/12)
    x0=mix(part,x1,.29)
    bend=-9+3*rnd()
    arc=7
    break
   case 'wave':
    x0=mix(part,x1,.64)
    y1+=wave*7*sin(x1*.13+phase)+.15*part*sin(x1*.048)
    bend=(side*6+5*cos(.19*x1))*wave
    break
   case 'fringe':
    x0=mix(part,x1,.61)
    bend=-3+.47*part+9*wave*sin(x1*.11)
    y1+=.0025*x1*x1+3*sin(x1*.1+phase)
    break
   case 'quiff':
    x0=x1*.8-15*sign(part)
    y1+=10-ramp(abs(x1),17,56)*17
    arc=2
    bend=-5*sign(part)
    break
   default:
    y1-=ramp(abs(x1),25,56)*(kind==='crop'?6:17)
    x0=x1*.77+part*.54
    bend=.32*part+6*sin(phase+.099*x1)
    if(buzz){x0=x1;y1+=16}
  }
  const y0=(compact?81:88)+9*rnd()-ramp(abs(x0),25,55)*14
  const width=buzz?.33:(compact?4.1:5.6)+3*rnd(),lift=buzz?.5:(compact?1.7:3.7)+rnd()*2.1
  for(let w=0;w<3;w++){
   const start=points.length/3,drift=w?7*(rnd()-.5):0
   const tone=.73+rnd()*.67
   const tip=Math.max(13,y1-(w?rnd()*(buzz||high?1.2:7):0))
   for(let j=0;j<=steps;j++){
    const u=j/steps,a=sin(PI*u)
    const x=mix(x0,x1+drift,u)+a*(bend+wave*3.8*sin(1.7*PI*u+phase+.08*x1))
    const y=mix(y0,tip,u)+arc*a
    const radius=w?.27+.35*(1-u):width*(.84+.15*a)*Math.pow(1-u,.37)
    for(const dir of [-1,1]){
     const X=x+dir*radius,Z=depth(X,y)+a*(lift+(w?.4:0))+mix(-1.6,.48,u)-1.6*bell((u-.02)/.25)
     points.push(X,y,Z)
     // UV bands match the shared material's normal and fine strand passes.
     uv.push(dir,!buzz&&(w===1||!w&&!high)?u:4+u)
     const c=tone*(1+.08*dir)
     colors.push(c,c,c)
    }
    const k=start+2*j
    if(j)indices.push(k-2,k-1,k,k,k-1,k+1)
   }
  }
 }
}

// Blend a clipped temple into the longer top. Reuse the existing skin and
// fibre samples so that a taper needs no new texture or per-frame update.
// Below one encodes taper strength. Above one the integer part selects
// the buzz (1) or brushed (2) hairline, the fraction seeds its shape.
export function maleFade(id){
 const [kind,part,,,trim]=cutFor(id)
 if(kind==='buzz')return part>5?1.18:1.35
 if(kind==='quiff')return part>0?2:2.35
 return (kind==='brush'||kind==='crop'?.64:.10)+Math.max(0,-trim)*.066
}
export const maleFadeShader=`
  if(cropFade>0.){
   float taperHeight=h+.18*p.z+5.*(fibre.g-.5);
   float clipSide=smoothstep(50.,69.,r)*(1.-smoothstep(43.,70.,p.z));
   float clipBack=1.-smoothstep(-74.,-19.,p.z);
   float trimmed=min(1.,cropFade)*max(clipSide,clipBack)*hair;
   trimmed*=1.-smoothstep(-6.,68.,taperHeight);
   float buzz=step(1.,cropFade)-step(2.,cropFade);
   float clippedRoots=clamp(.46+2.2*pore.x-.38*fibre.r+.67*(down.g-.5),0.,1.);
   diffuseColor.rgb=mix(diffuseColor.rgb,hairSkin,trimmed*(.074+.27*clippedRoots));
   groom*=1.-.7*trimmed;
   if(cropFade>1.){
    float clean=smoothstep(59.,75.,p.z)*(1.-smoothstep(43.,62.,r))*smoothstep(28.,44.,h);
    float lineH=54.+.19*p.x-19.*smoothstep(29.,60.,r);
    lineH+=(1.65-.9*buzz)*sin(2.4*cropFade+.081*p.x)-.64*cos(.13*p.x+cropFade);
    float recess=smoothstep(17.,43.,r)*(1.-smoothstep(44.,57.,r));
    lineH+=mix(2.7,2.2,buzz)*recess+1.4*sin(.098*p.x+8.*cropFade);
    lineH-=6.*smoothstep(29.,49.,r)+1.9*exp(-pow(abs(p.x+4.)/19.,2.));
    // Grow short, broken roots out of the same scan UVs as the skin.
    // Fade away inside 4 mm so fine tips never dangle across the forehead.
    float reach=h-lineH;
    float rootSlope=mix(cropFade>2.2?-.39:.45,.17,buzz);
    float alongRoot=(p.x+rootSlope*reach+.61*sin(.22*p.x+.16*h))/81.;
    vec4 tips=texture2D(fibreMap,vec2(alongRoot,.012*reach));
    float rootsEnd=reach+2.45*(tips.r-.5)+3.1*(tips.g-.5)+1.84*(down.g-.5);
    float cover=smoothstep(-4.1,3.45,rootsEnd);
    cover+=.41*(1.-cover)*smoothstep(-5.4,.6,rootsEnd)*smoothstep(.24,.81,tips.g);
    vec3 forehead=complexion*skinTint(pore)*vec3(.86,.79,.78);
    vec3 topShade;
    if(buzz>.5){
     float grain=clamp(.22+3.3*pore.x+2.9*pore.y+.32*(fibre.g-.5),0.,1.);
     topShade=hairTint*.64+vec3(.069,.066,.064)*(.14+grain)*(.78+2.1*trimmed);
     topShade=mix(topShade,hairSkin,(1.-step(1.25,cropFade))*(.068+.084*grain));
    }else{
     float direction=cropFade>2.2?-1.:1.;
     float comb=(direction*p.x+.48*h-.002*h*h+.083*p.z+3.7*sin(h*.075+.021*p.x))/100.;
     vec4 strokes=texture2D(fibreMap,vec2(comb,(p.z-h)*.006));
     float gleam=exp(-pow(abs(h-79.+.21*p.x)/12.,2.));
     float shine=(.0025+.018*gleam)*strokes.g*(.4+2.2*strokes.r);
     topShade=dye*(.19+.71*strokes.g+.96*strokes.r)+vec3(shine);
     topShade=mix(topShade,diffuseColor.rgb,1.-max(clean,smoothstep(29.,80.,h)));
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,topShade,hair);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(forehead,topShade,cover),clean);
    groom*=1.-max(buzz,.89*clean);
   }
  }
`

// The scan's authored normals preserve the old fringe with a long tip
// over the temple. Blend only that strip toward the fitted forehead arc.
// All three LODs share these attributes, so this is a one-time adjustment.
export function maleHairNormals(levels,id){
 const {position,restFace,normal}=levels[2].attributes
 const short=maleFade(id)>1
 for(let i=0;i<position.count;i++){
  const x=restFace.getX(i),y=restFace.getY(i),z=restFace.getZ(i)
  if(y<=24||y>=85||z<54)continue
  const strength=ramp(y,24,38)*(1-ramp(y,59,85))*ramp(z,54,76)*
   (1-ramp(abs(x),42,64))*(short?1:.56)
  if(strength<.01)continue
  const nx=mix(normal.getX(i),.011*position.getX(i),strength)
  const ny=mix(normal.getY(i),.0042*(position.getY(i)-10),strength)
  const nz=mix(normal.getZ(i),1,strength)
  const d=Math.hypot(nx,ny,nz)||1
  normal.setXYZ(i,nx/d,ny/d,nz/d)
 }
}
