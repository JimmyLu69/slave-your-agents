// HUTUBS (Brinkmann et al., 2019, CC BY 4.0), see assets/office-people-CREDITS.txt.
// Each row averages the two ears: d5/d6, rotation/flare (degrees), d1/d3,
// mean of d8/d9, lower/upper rim projection, left minus right d5 (all mm).
// Projection samples come from the corresponding pp head mesh. At -17/61
// and +17/61 pinna heights from the canal take the median of 10 outermost
// points on each side in a 3.4 mm slice (-40 < front axis < 3 mm), relative
// to the same statistic at the canal. Exclude dummies and repeat subjects.
const shapes={
  2:[61.1,29.8,12.6,25.8,18.2,16.6,12.7,-5.7,3.2,-0.9], // pp89
  3:[69.2,32.0,15.2,11.8,19.6,19.6,12.9,-0.6,-1.3,-0.7], // pp10
  5:[62.6,29.3,22.6,9.7,15.5,21.1,11.6,-3.1,-1.0,-0.6], // pp5
  8:[69.2,32.8,16.8,27.4,18.8,20.9,11.4,-6.1,4.0,-1.8], // pp47
  9:[57.9,31.9,0.5,31.8,17.8,21.5,11.8,-7.9,3.4,-1.0], // pp57
 13:[55.9,26.2,6.8,19.8,16.8,15.9,11.0,-2.2,3.7,-1.3], // pp41
 15:[68.5,30.6,6.6,29.6,19.8,18.3,14.7,-3.2,3.3,-0.4], // pp68
 16:[61.5,24.8,16.6,21.0,18.8,14.7,10.6,-5.4,-1.1,0.5], // pp11
 18:[64.4,31.7,5.9,38.9,18.2,16.1,12.5,-6.6,0.0,1.3], // pp69
 20:[63.2,26.7,10.0,38.6,22.0,17.1,13.7,-4.9,4.8,-0.5], // pp33
 22:[64.3,34.4,11.0,19.8,20.0,18.0,10.9,-5.1,3.7,0.8], // pp61
 24:[57.9,28.6,16.4,22.3,17.2,20.6,11.2,-1.1,2.0,0.0], // pp9
 26:[57.0,27.3,3.4,37.3,17.6,13.0,10.3,-4.3,4.2,-0.8], // pp46
 28:[56.0,30.9,3.9,20.2,17.2,17.6,11.7,-3.7,3.5,-1.8], // pp16
 30:[64.2,29.3,14.1,38.2,19.1,16.5,12.5,-5.0,1.1,0.7], // pp8
 33:[64.1,28.2,13.8,20.8,19.9,16.3,10.7,-6.9,6.1,0.5], // pp20
 35:[59.9,31.9,13.0,18.9,17.6,19.3,12.7,-4.3,-0.4,-1.1], // pp44
 38:[61.9,29.6,18.6,18.8,17.2,19.0,10.2,-3.7,3.0,1.8], // pp90
 39:[56.7,29.3,11.0,23.0,16.2,14.0,10.7,-7.1,3.2,-0.8], // pp78
 41:[65.3,32.3,8.2,29.1,19.9,14.2,10.6,-3.6,5.6,-0.2], // pp66
 43:[63.1,32.0,9.4,13.7,17.7,18.6,11.9,-8.0,5.2,-0.3], // pp23
 45:[60.9,27.6,6.3,27.0,17.5,14.0,13.4,-3.9,3.8,-0.7], // pp55
 46:[58.1,25.5,8.3,23.7,18.0,16.2,11.4,-6.2,4.9,-0.6], // pp22
 48:[62.3,28.1,10.1,39.7,21.1,17.9,10.9,-8.7,4.2,-2.0], // pp49
 50:[64.5,34.4,7.7,31.6,17.6,18.6,12.3,-5.3,3.7,0.1], // pp71
 52:[60.8,30.2,7.5,27.1,19.2,18.6,13.0,-7.2,6.0,0.0], // pp95
 54:[64.0,27.7,10.9,19.1,16.6,17.1,14.0,-5.1,2.5,-0.1], // pp45
 56:[69.6,31.9,18.6,28.8,17.4,20.4,14.4,-5.5,0.9,0.1], // pp58
 58:[60.4,28.4,14.4,23.1,19.5,19.4,11.1,-2.4,4.9,-0.6], // pp60
 60:[60.7,25.4,9.6,37.2,18.6,20.1,12.5,-5.2,3.5,-0.6], // pp4
}
const bell=x=>Math.exp(-x*x)
function ramp(x,a,b){
 const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
 return t*t*(3-2*t)
}
export function fitMaleEars(base,p,id){
 const ref=base.levels[2].attributes.position
 const shape=shapes[id+1]
 if(!shape)return
 const [height,width,rotation,flare,cavity,span,depth,low,top,asym]=shape
 // Fit deviations on the existing animated surface instead of cutting
 // through its hair, sideburn and jaw attachments.
 const tilt=(11-rotation)*.013
 const offset=Math.sin(5.26*id)
 const prominence=(flare-24)*.16,upper=(top-3.4)*.36,lobe=(low+5.1)*.46
 const relief=.58+.14*(depth-11.45)
 for(let i=0;i<p.count;i++){
  const x=ref.getX(i),a=Math.abs(x)
  if(a<53)continue
  const y=ref.getY(i),z=ref.getZ(i)
  if(y< -66||y>32||z< -55||z>29)continue
  const s=Math.sign(x),v=y+20,u=z+11+.34*v
  const weight=ramp(a,53,68)*ramp(y,-66,-43)*(1-ramp(y,10,32))*
   (1-ramp(Math.abs(u),17,37))*(1-ramp(z,9,28))
  if(weight<=0)continue
  const lower=ramp(-v,8,26),rim=ramp(a,68,82)
  const tr=s*asym
  // Keep the softer lobe free to move independently of the upper rim.
  const fold=bell((u-1.4)/4.6)*bell((v-7)/12)
  const bowl=bell((u-6.5)/(.26*span))*bell((v+1.6)/(.40*cavity))
  const tragus=bell((u-11.5)/4.6)*bell((v+3.4)/5.2)
  const dx=prominence*(.15+.85*rim)+upper*rim*ramp(v,0,19)+lower*lobe+
   relief*(.99*fold-1.45*bowl)+(2.5+offset*.57)*tragus
  const dy=offset*1.7+v*((height+.5*tr)/61-1)*.84-lower*lobe*.64+
   (cavity-17.8)*.09*(v+1.6)*bowl
  const dz=offset*1.29-.19*tr+v*tilt+u*((width/29.5-1)*.77+.04*lower*lobe)+
   (span-17.2)*.09*(u-6.5)*bowl
  p.setXYZ(i,p.getX(i)+s*dx*weight,p.getY(i)+dy*weight,p.getZ(i)+dz*weight)
 }
}

// Local occlusion stays on the original landmarks as the ear changes
// height and angle. Keep the tragus forward of the darker conchal bowl.
export const maleEarShader=`
    if(r>61.&&p.z<18.&&p.z> -38.&&h<13.&&h> -52.){
     float v=h+20.,u=p.z+11.+.34*v;
     float variation=sin(faceSeed*3.4);
     float pinna=smoothstep(61.,68.,r)*smoothstep(-52.,-42.,h)*(1.-smoothstep(7.,12.,h));
     // Carry a strip of skin between the sideburn and the tragus.
     float border=14.8+1.2*variation+.14*v+.65*down.r;
     float clear=smoothstep(60.,67.,r)*(1.-smoothstep(border,border+5.,u))*smoothstep(2.,9.,u)*
      smoothstep(-19.,-12.,v)*(1.-smoothstep(8.,20.,v));
     vec3 tissueColor=complexion*skinTint(pore)*vec3(.83,.652,.615);
     diffuseColor.rgb=mix(diffuseColor.rgb,max(diffuseColor.rgb,tissueColor),clear);
     groom*=1.-clear;
     pinna*=1.-hair*(1.-clear);
     pinna*=1.-smoothstep(11.,17.,abs(u));
     float ring=length(vec2(u*.078+.055,v*.036));
     float scapha=exp(-pow(abs(ring-.69)/.10,2.))*smoothstep(-19.,-5.,v);
     vec2 q=vec2((u-6.4)*.183,(v+1.6)*.152);
     float concha=exp(-dot(q,q));
     float tragus=exp(-pow(abs(u-11.)/2.,2.)-pow(abs(v+3.9)/4.5,2.));
     float opening=exp(-pow(abs(u-7.3-.15*v)/2.2,2.)-pow(abs(v+3.6)/3.4,2.));
     float ridge=exp(-pow(abs(length(q)-1.3)/.22,2.))*(1.-smoothstep(4.,8.,u));
     float shadow=(.25+.09*variation)*scapha*(1.-smoothstep(1.,11.,u))+.36*concha+.36*opening;
     diffuseColor.rgb*=1.-pinna*(shadow*vec3(.86,1.,1.04)-.22*tragus-.14*ridge);
    }
`
