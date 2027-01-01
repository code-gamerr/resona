// Pure image analysis, musical mapping and export functions.
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const COLS=16, ROWS=8;
export const SCALES={
 pentatonic:{name:"Warm pentatonic",steps:[0,2,4,7,9]},
 minor:{name:"Reflective minor",steps:[0,3,5,7,10]},
 japanese:{name:"Hirajoshi",steps:[0,2,3,7,8]},
 major:{name:"Bright major",steps:[0,2,4,5,7,9,11]}
};
export function rgbToHsl(r,g,b){
 r/=255;g/=255;b/=255;
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
 let h=0,s=0;
 if(d){s=d/(1-Math.abs(2*l-1));
  if(max===r)h=((g-b)/d+(g<b?6:0))*60;
  else if(max===g)h=((b-r)/d+2)*60;
  else h=((r-g)/d+4)*60;
 }
 return {h,s,l,chroma:d};
}
export function colorName(rgb){
 const [r,g,b]=rgb,{h:hue,l,chroma}=rgbToHsl(r,g,b);
 if(l<.13)return "near-black";
 if(l>.9&&chroma<.16)return "off-white";
 if(chroma<.09)return "gray";
 let n;
 if(hue<15||hue>=345)n="red";
 else if(hue<40)n=l<.42?"brown":"orange";
 else if(hue<68)n=l<.45?"ochre":"yellow";
 else if(hue<165)n="green";
 else if(hue<195)n="teal";
 else if(hue<255)n="blue";
 else if(hue<290)n="purple";
 else n="pink";
 if(n!=="brown"&&n!=="ochre"){if(l<.28)return "dark "+n;if(l>.75)return "pale "+n;}
 return n;
}
export const hex=rgb=>"#"+rgb.map(c=>Math.round(clamp(c,0,255)).toString(16).padStart(2,"0")).join("");
export const fromHex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
export const luminance=(r,g,b)=>(.2126*r+.7152*g+.0722*b)/255;

export function analyze(data,w,h,cols=COLS,rows=ROWS){
 if(!w||!h||data.length!==w*h*4)throw new Error("Invalid image data");
 const lum=new Float32Array(w*h),edges=new Float32Array(w*h);
 for(let i=0;i<w*h;i++)lum[i]=luminance(data[i*4],data[i*4+1],data[i*4+2]);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const gx=(lum[y*w+Math.min(w-1,x+1)]-lum[y*w+Math.max(0,x-1)])/2;
  const gy=(lum[Math.min(h-1,y+1)*w+x]-lum[Math.max(0,y-1)*w+x])/2;
  edges[y*w+x]=Math.hypot(gx,gy);
 }
 let total=0,total2=0,edgeTotal=0;
 const acc=Array.from({length:cols*rows},()=>({r:0,g:0,b:0,l:0,l2:0,e:0,n:0}));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,c=Math.min(cols-1,Math.floor(x*cols/w)),r=Math.min(rows-1,Math.floor(y*rows/h));
  const a=acc[r*cols+c];
  a.r+=data[i*4];a.g+=data[i*4+1];a.b+=data[i*4+2];a.l+=lum[i];a.l2+=lum[i]**2;a.e+=edges[i];a.n++;
  total+=lum[i];total2+=lum[i]**2;edgeTotal+=edges[i];
 }
 const cells=[];
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  const a=acc[r*cols+c],n=a.n||1,rgb=[a.r/n,a.g/n,a.b/n],l=a.l/n;
  cells.push({col:c,row:r,rgb,hex:hex(rgb),lum:l,edge:a.e/n,contrast:Math.sqrt(Math.max(0,a.l2/n-l*l)),color:colorName(rgb)});
 }
 const brightness=total/(w*h),contrast=Math.sqrt(Math.max(0,total2/(w*h)-brightness**2));
 return {w,h,cols,rows,cells,lum,edges,brightness,contrast,detail:edgeTotal/(w*h)};
}

export function palette(data,k=5){
 const pts=[];const pixels=data.length/4,step=Math.max(1,Math.floor(pixels/3000));
 for(let i=0;i<pixels;i+=step)pts.push([data[i*4],data[i*4+1],data[i*4+2]]);
 if(!pts.length)return [];
 const dist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
 const centers=[pts[Math.floor(pts.length/2)].slice()];
 while(centers.length<k){
  let best=-1,bi=0;
  for(let i=0;i<pts.length;i++){let d=Infinity;for(const c of centers)d=Math.min(d,dist(pts[i],c));if(d>best){best=d;bi=i;}}
  if(best<=0)break;
  centers.push(pts[bi].slice());
 }
 let labels=new Array(pts.length).fill(0);
 for(let it=0;it<8;it++){
  const sums=centers.map(()=>[0,0,0,0]);
  pts.forEach((p,i)=>{let bi=0,bd=Infinity;centers.forEach((c,j)=>{const d=dist(p,c);if(d<bd){bd=d;bi=j;}});labels[i]=bi;sums[bi][0]+=p[0];sums[bi][1]+=p[1];sums[bi][2]+=p[2];sums[bi][3]++;});
  sums.forEach((s,j)=>{if(s[3])centers[j]=[s[0]/s[3],s[1]/s[3],s[2]/s[3]];});
 }
 const counts=centers.map(()=>0);labels.forEach(l=>counts[l]++);
 return centers.map((c,i)=>({hex:hex(c),name:colorName(c),share:counts[i]/pts.length})).filter(c=>c.share>0).sort((a,b)=>b.share-a.share);
}

export const midiHz=m=>440*Math.pow(2,(m-69)/12);
export function noteName(m){return ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][((m%12)+12)%12]+(Math.floor(m/12)-1);}
export function scaleNote(degree,scale="pentatonic",base=48){
 const s=(SCALES[scale]||SCALES.pentatonic).steps;
 degree=Math.max(0,Math.round(degree));
 return base+12*Math.floor(degree/s.length)+s[degree%s.length];
}
function waveFor(c){
 const {h,chroma}=rgbToHsl(...c.rgb);
 if(chroma<.1)return "sine";
 if(h<75||h>=330)return "triangle";
 if(h<195)return "sine";
 return "square";
}
export function cellMidi(c,row=c.row,scale="pentatonic",mapping="position",rows=ROWS){
 const degree=mapping==="brightness"?Math.round(clamp(c.lum)*10):Math.round((1-row/Math.max(1,rows-1))*(ROWS-1));
 return scaleNote(degree+2,scale,48);
}
export function compose(a,{scale="pentatonic",tempo=100,mapping="position",texture="rich",bass=true}={}){
 const step=60/clamp(tempo,40,200)/2;
 const maxEdge=Math.max(...a.cells.map(c=>c.edge),1e-6);
 const events=[];
 for(let col=0;col<a.cols;col++){
  const candidates=Array.from({length:a.rows},(_,row)=>{const c=a.cells[row*a.cols+col];return {c,row,score:.65*c.edge/maxEdge+.35*clamp(.4+Math.abs(c.lum-a.brightness)*2)};});
  candidates.sort((x,y)=>y.score-x.score||x.row-y.row);
  const count=texture==="simple"?1:3,chosen=[];
  for(const q of candidates){
   if(chosen.every(p=>Math.abs(p.row-q.row)>=2))chosen.push(q);
   if(chosen.length===count)break;
  }
  chosen.forEach((q,i)=>{
   events.push({col,row:q.row,time:col*step+(count===1?0:i*step/6),duration:step*1.65,
    midi:cellMidi(q.c,q.row,scale,mapping,a.rows),velocity:(i===0?.19:.09)*(.55+.45*q.c.lum),
    pan:(col/Math.max(1,a.cols-1))*1.6-.8,wave:waveFor(q.c),layer:i===0?"melody":"texture"});
  });
  if(bass&&col%4===0){
   const cells=Array.from({length:a.rows},(_,r)=>a.cells[r*a.cols+col]);
   const avg=cells.reduce((s,c)=>s+c.lum,0)/a.rows;
   events.push({col,row:a.rows-1,time:col*step,duration:step*3.8,midi:scaleNote(avg>.55?3:0,scale,36),velocity:.16,pan:0,wave:"sine",layer:"bass"});
  }
 }
 events.sort((x,y)=>x.time-y.time);
 return {events,step,duration:a.cols*step+step*4};
}
export function positionName(col,row,cols=COLS,rows=ROWS){
 const x=(col+.5)/cols,y=(row+.5)/rows;
 const v=y<1/3?"top":y>2/3?"bottom":"middle";
 const h=x<1/3?"left":x>2/3?"right":"center";
 if(v==="middle"&&h==="center")return "center";
 if(h==="center")return v+" center";
 return v+" "+h;
}
export function describeCell(a,col,row){
 const c=a.cells[row*a.cols+col];
 const light=c.lum<.25?"very dark":c.lum<.45?"dark":c.lum<.7?"medium-light":"bright";
 const detail=c.edge>Math.max(.035,a.detail*1.35)?"strong edges and fine detail":c.edge<a.detail*.6?"smooth area":"moderate detail";
 return positionName(col,row,a.cols,a.rows)+": "+c.color+", "+light+", "+detail+".";
}
export function describe(a,pal,w=a.w,h=a.h){
 const orient=w/h>1.15?"landscape":w/h<.87?"portrait":"nearly square";
 const colors=[...new Set(pal.map(p=>p.name))].slice(0,3);
 const list=colors.length>1?colors.slice(0,-1).join(", ")+" and "+colors.at(-1):colors[0]||"no distinct color";
 let weight=0,sum=0;for(const c of a.cells){const q=c.edge+.001;weight+=q;sum+=q*c.col;}
 const balance=weight?(sum/weight)/Math.max(1,a.cols-1):.5;
 const side=balance<.44?"left":balance>.56?"right":"evenly distributed";
 const bright=[...a.cells].sort((x,y)=>y.lum-x.lum)[0];
 const detail=[...a.cells].sort((x,y)=>y.edge-x.edge)[0];
 return "A "+orient+" image, mostly "+list+". Overall it is "+(a.brightness<.35?"dark":a.brightness<.65?"mid-toned":"bright")+", with "+(a.contrast<.12?"soft":a.contrast<.23?"moderate":"strong")+" contrast. "+
 (side==="evenly distributed"?"Visual detail is spread fairly evenly from left to right.":"More visual detail sits on the "+side+" side.")+
 " The brightest region is the "+positionName(bright.col,bright.row,a.cols,a.rows)+", and the most detailed region is the "+positionName(detail.col,detail.row,a.cols,a.rows)+".";
}
export function similarity(a,b){
 const pa=a.palette.map(p=>fromHex(p.hex)),pb=b.palette.map(p=>fromHex(p.hex));
 const dist=(x,y)=>Math.sqrt((x[0]-y[0])**2+(x[1]-y[1])**2+(x[2]-y[2])**2)/441.7;
 let d=0;
 a.palette.forEach((p,i)=>d+=p.share*Math.min(...pb.map(q=>dist(pa[i],q))));
 b.palette.forEach((p,i)=>d+=p.share*Math.min(...pa.map(q=>dist(pb[i],q))));
 d=d/2+.25*Math.abs(a.brightness-b.brightness)+.3*Math.abs(a.contrast-b.contrast)+Math.abs(a.detail-b.detail);
 return clamp(1-d*1.8);
}
export const VISION={
 protanopia:[[.567,.433,0],[.558,.442,0],[0,.242,.758]],
 deuteranopia:[[.625,.375,0],[.7,.3,0],[0,.3,.7]],
 tritanopia:[[.95,.05,0],[0,.433,.567],[0,.475,.525]]
};
export function visionColors(data,type,enhance=false){
 const out=new Uint8ClampedArray(data),m=VISION[type];
 if(!m)return out;
 for(let i=0;i<data.length;i+=4){
  const r=data[i],g=data[i+1],b=data[i+2];
  const s=m.map(row=>row[0]*r+row[1]*g+row[2]*b);
  if(!enhance){out[i]=s[0];out[i+1]=s[1];out[i+2]=s[2];}
  else{
   const er=r-s[0],eg=g-s[1],eb=b-s[2];
   if(type==="tritanopia"){out[i]=r+.8*er+.4*eb;out[i+1]=g+.7*eg+.4*eb;out[i+2]=b;}
   else{out[i]=r;out[i+1]=g+.7*er+eg;out[i+2]=b+.7*er+eb;}
  }
 }
 return out;
}
export function contourMask(a,sensitivity=55){
 const sorted=Float32Array.from(a.edges).sort();
 const percentile=clamp(.98-sensitivity/100*.30,.5,.99);
 const threshold=Math.max(.012,sorted[Math.floor((sorted.length-1)*percentile)]);
 return Uint8Array.from(a.edges,e=>e>=threshold?1:0);
}
export const escapeHTML=s=>String(s??"").replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&#39;"}[c]));
export function contourSVG(a,mask,title="Artwork"){
 let d="";
 for(let y=0;y<a.h;y++){
  let x=0;
  while(x<a.w){
   if(!mask[y*a.w+x]){x++;continue;}
   const start=x;while(x<a.w&&mask[y*a.w+x])x++;
   d+="M"+start+" "+y+"h"+(x-start)+"v1h-"+(x-start)+"z";
  }
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -12 '+(a.w+16)+' '+(a.h+20)+'"><title>'+escapeHTML(title)+' — contour map</title>'+
 '<rect x="-8" y="-12" width="'+(a.w+16)+'" height="'+(a.h+20)+'" fill="white"/><circle cx="-3" cy="-6" r="2" fill="black"/>'+
 '<path fill="black" d="'+d+'"/><rect x="0" y="0" width="'+a.w+'" height="'+a.h+'" fill="none" stroke="black"/></svg>';
}
function sample(a,u,v){
 const x=Math.min(a.w-1,Math.floor(clamp(u)*(a.w-1))),y=Math.min(a.h-1,Math.floor(clamp(v)*(a.h-1)));
 return y*a.w+x;
}
function blur(src,w,h,radius){
 let cur=Float32Array.from(src);
 for(let pass=0;pass<2;pass++){
  const tmp=new Float32Array(w*h),out=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let sum=0,n=0;for(let k=-radius;k<=radius;k++){const xx=Math.max(0,Math.min(w-1,x+k));sum+=cur[y*w+xx];n++;}tmp[y*w+x]=sum/n;
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let sum=0,n=0;for(let k=-radius;k<=radius;k++){const yy=Math.max(0,Math.min(h-1,y+k));sum+=tmp[yy*w+x];n++;}out[y*w+x]=sum/n;
  }
  cur=out;
 }
 return cur;
}
export function reliefGrid(a,{depth=6,aspect=a.w/a.h}={}){
 const nx=aspect>=1?100:Math.max(24,Math.round(100*aspect));
 const ny=aspect>=1?Math.max(24,Math.round(100/aspect)):100;
 const width=aspect>=1?120:120*aspect,height=aspect>=1?120/aspect:120;
 // Smooth fine brush texture so the printed relief emphasizes larger shapes.
 const smooth=blur(a.lum,a.w,a.h,4),edges=new Float32Array(a.w*a.h);
 for(let y=0;y<a.h;y++)for(let x=0;x<a.w;x++){
  const gx=(smooth[y*a.w+Math.min(a.w-1,x+1)]-smooth[y*a.w+Math.max(0,x-1)])/2;
  const gy=(smooth[Math.min(a.h-1,y+1)*a.w+x]-smooth[Math.max(0,y-1)*a.w+x])/2;
  edges[y*a.w+x]=Math.hypot(gx,gy);
 }
 const sorted=Float32Array.from(edges).sort();
 const ref=Math.max(.006,sorted[Math.floor((sorted.length-1)*.97)]);
 const z=[];
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
  const u=x/(nx-1),v=y/(ny-1);let e=0,l=0;
  for(const [dx,dy] of [[0,0],[-.004,0],[.004,0],[0,-.004],[0,.004]]){
   const i=sample(a,u+dx,v+dy);e+=edges[i]/5;l+=smooth[i]/5;
  }
  let zz=2+depth*(.25*clamp(e/ref)+.75*l);
  if(x>0&&y>0&&x<4&&y<4)zz=2+depth+1;
  z.push(zz);
 }
 return {nx,ny,width,height,z};
}
export function reliefTriangles(g){
 const {nx,ny,width,height,z}=g,tris=[];
 const p=(x,y,bottom=false)=>[x/(nx-1)*width,-y/(ny-1)*height,bottom?0:z[y*nx+x]];
 for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
  const a=p(x,y),b=p(x+1,y),c=p(x+1,y+1),d=p(x,y+1);
  tris.push([a,d,c],[a,c,b]);
  const A=p(x,y,true),B=p(x+1,y,true),C=p(x+1,y+1,true),D=p(x,y+1,true);
  tris.push([A,B,C],[A,C,D]);
 }
 const perimeter=[];
 for(let x=0;x<nx-1;x++)perimeter.push([[x,0],[x+1,0]]);
 for(let y=0;y<ny-1;y++)perimeter.push([[nx-1,y],[nx-1,y+1]]);
 for(let x=nx-1;x>0;x--)perimeter.push([[x,ny-1],[x-1,ny-1]]);
 for(let y=ny-1;y>0;y--)perimeter.push([[0,y],[0,y-1]]);
 for(const [[x1,y1],[x2,y2]] of perimeter){
  const a=p(x1,y1),b=p(x2,y2),A=p(x1,y1,true),B=p(x2,y2,true);
  tris.push([a,b,B],[a,B,A]);
 }
 return tris;
}
export function encodeSTL(tris){
 const buf=new ArrayBuffer(84+tris.length*50),v=new DataView(buf);
 new Uint8Array(buf,0,80).set(new TextEncoder().encode("Resona tactile relief; units: mm"));
 v.setUint32(80,tris.length,true);
 let o=84;
 for(const t of tris){
  const [a,b,c]=t,u=b.map((q,i)=>q-a[i]),w=c.map((q,i)=>q-a[i]);
  const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],len=Math.hypot(...n)||1;
  for(const q of [...n.map(x=>x/len),...a,...b,...c]){v.setFloat32(o,q,true);o+=4;}
  v.setUint16(o,0,true);o+=2;
 }
 return buf;
}
export function encodeWAV(channels,sampleRate){
 const nc=channels.length,n=channels[0].length,buf=new ArrayBuffer(44+n*nc*2),v=new DataView(buf);
 const str=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
 str(0,"RIFF");v.setUint32(4,36+n*nc*2,true);str(8,"WAVE");str(12,"fmt ");
 v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,nc,true);v.setUint32(24,sampleRate,true);
 v.setUint32(28,sampleRate*nc*2,true);v.setUint16(32,nc*2,true);v.setUint16(34,16,true);
 str(36,"data");v.setUint32(40,n*nc*2,true);
 let o=44;
 for(let i=0;i<n;i++)for(let c=0;c<nc;c++){const s=clamp(channels[c][i],-1,1);v.setInt16(o,s<0?s*32768:s*32767,true);o+=2;}
 return buf;
}
export function encodeMIDI(score,tempo=100){
 const vlq=n=>{const out=[n&127];while((n>>=7))out.unshift((n&127)|128);return out;};
 const ticks=t=>Math.round(t*tempo/60*480),ev=[];
 for(const e of score.events){
  ev.push({t:ticks(e.time),d:[0x90,e.midi,Math.round(clamp(e.velocity*4,.1,1)*127)]});
  ev.push({t:ticks(e.time+e.duration),d:[0x80,e.midi,0]});
 }
 ev.sort((a,b)=>a.t-b.t||(a.d[0]===0x80?0:1)-(b.d[0]===0x80?0:1));
 const mp=Math.round(60000000/tempo);
 const track=[0,0xff,0x51,3,(mp>>16)&255,(mp>>8)&255,mp&255];
 let last=0;
 for(const e of ev){track.push(...vlq(e.t-last),...e.d);last=e.t;}
 track.push(0,0xff,0x2f,0);
 const n=track.length;
 return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255,...track]);
}

