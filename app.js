import * as C from "./core.js";
const $=id=>document.getElementById(id);
const canvas=$("artCanvas"),ctx=canvas.getContext("2d");
const studio=$("studioCanvas"),sctx=studio.getContext("2d",{willReadFrequently:true});
const S={arts:[],art:null,source:null,a:null,view:"original",col:7,row:3,limit:12,saved:new Set(),playing:false,score:null,playCol:-1,active:[],audio:null,token:0,raf:0,relief:null,studioHistory:[],sx:8,sy:4};
let noticeTimer;
function notice(msg){clearTimeout(noticeTimer);$("notice").textContent=msg;if(msg)noticeTimer=setTimeout(()=>$("notice").textContent="",7000);}
function announce(msg){$("live").textContent=msg;}
function makeCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c;}
function loadImage(src){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error("This image could not be opened."));im.src=src;});}
function download(data,name,type){const blob=data instanceof Blob?data:new Blob([data],{type});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function slug(){return (S.art?.title||"artwork").normalize("NFKD").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60).toLowerCase()||"artwork";}
function options(){return {scale:$("scale").value,tempo:Number($("tempo").value),mapping:$("mapping").value,texture:$("texture").value,bass:$("bass").checked};}
function store(){try{localStorage.setItem("resona-saved",JSON.stringify([...S.saved]));}catch{}}
try{const v=JSON.parse(localStorage.getItem("resona-saved")||"[]");if(Array.isArray(v))S.saved=new Set(v);}catch{}

function audio(){
 if(!S.audio){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)throw new Error("Audio is not supported in this browser.");
  S.audio=new AC();
  S.master=S.audio.createGain();S.master.gain.value=Number($("volume").value)/100;
  const comp=S.audio.createDynamicsCompressor();S.master.connect(comp);comp.connect(S.audio.destination);
 }
 if(S.audio.state==="suspended")S.audio.resume();
 return S.audio;
}
function tone(ac,dest,e,when){
 const osc=ac.createOscillator(),gain=ac.createGain(),filter=ac.createBiquadFilter();
 osc.type=e.wave||"sine";osc.frequency.value=C.midiHz(e.midi);
 filter.type="lowpass";filter.frequency.value=e.wave==="square"?1100:3200;
 const vol=e.wave==="square"?e.velocity*.48:e.velocity;
 gain.gain.setValueAtTime(.0001,when);
 gain.gain.exponentialRampToValueAtTime(Math.max(.0002,vol),when+.018);
 gain.gain.exponentialRampToValueAtTime(.0001,when+e.duration);
 osc.connect(filter);filter.connect(gain);
 if(ac.createStereoPanner){const p=ac.createStereoPanner();p.pan.value=e.pan||0;gain.connect(p);p.connect(dest);}else gain.connect(dest);
 osc.start(when);osc.stop(when+e.duration+.03);
 return osc;
}
function single(e){
 try{const ac=audio();const o=tone(ac,S.master,{duration:.55,velocity:.18,...e},ac.currentTime+.01);return o;}catch(err){notice(err.message);}
}
function stop(){
 cancelAnimationFrame(S.raf);
 for(const o of S.active){try{o.stop();}catch{}}
 S.active=[];S.playing=false;S.playCol=-1;
 $("playBtn").innerHTML='<span aria-hidden="true">▶</span>';
 $("playBtn").setAttribute("aria-label","Play artwork as sound");
 $("playStatus").textContent="Listen to this artwork";
 $("timeLabel").textContent="0:00";
 if(S.a){draw();drawScore();}
}
function play(){
 if(!S.a)return;
 if(S.playing){stop();return;}
 try{
  stopSpeech();
  const ac=audio(),start=ac.currentTime+.08;
  S.score=C.compose(S.a,options());
  S.active=S.score.events.map(e=>tone(ac,S.master,e,start+e.time));
  S.playing=true;
  $("playBtn").innerHTML='<span aria-hidden="true">■</span>';
  $("playBtn").setAttribute("aria-label","Stop artwork sound");
  $("playStatus").textContent="Scanning left to right";
  let last=-1;
  const tick=()=>{
   if(!S.playing)return;
   const t=Math.max(0,ac.currentTime-start);
   if(t>=S.score.duration){stop();return;}
   const col=Math.min(C.COLS-1,Math.floor(t/S.score.step));
   S.playCol=t<S.score.step*C.COLS?col:-1;
   $("timeLabel").textContent="0:"+String(Math.floor(t)).padStart(2,"0");
   if(last!==col){last=col;draw();drawScore();}
   S.raf=requestAnimationFrame(tick);
  };
  tick();
 }catch(e){notice(e.message);}
}
function stopSpeech(){if("speechSynthesis" in window)window.speechSynthesis.cancel();}
function speak(text){
 if(!("speechSynthesis" in window)||!window.SpeechSynthesisUtterance){notice("Spoken reading is not supported in this browser. The description is available as text.");return;}
 stop();stopSpeech();
 const u=new SpeechSynthesisUtterance(text);u.lang="en-US";u.rate=.96;
 const voices=window.speechSynthesis.getVoices();
 const voice=voices.find(v=>v.localService&&v.lang.startsWith("en"));
 if(voice)u.voice=voice;
 window.speechSynthesis.speak(u);
}
function descriptionText(){
 const a=S.art;
 return a.title+(a.artist?", by "+a.artist:"")+(a.date?", "+a.date:"")+". "+C.describe(S.a,a.palette,a.width,a.height);
}

async function selectArt(art,{scroll=false,source=null}={}){
 const token=++S.token;
 try{
  const im=source||await loadImage(art.image);
  if(token!==S.token)return false;
  stop();stopSpeech();
  const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
  const ratio=Math.min(1,1000/Math.max(iw,ih));
  const src=makeCanvas(Math.max(1,Math.round(iw*ratio)),Math.max(1,Math.round(ih*ratio)));
  const sc=src.getContext("2d");sc.fillStyle="#fff";sc.fillRect(0,0,src.width,src.height);sc.drawImage(im,0,0,src.width,src.height);
  const ar=320/Math.max(iw,ih),aw=Math.max(32,Math.round(iw*ar)),ah=Math.max(32,Math.round(ih*ar));
  const ac=makeCanvas(aw,ah),ax=ac.getContext("2d",{willReadFrequently:true});
  ax.drawImage(src,0,0,aw,ah);
  const pixels=ax.getImageData(0,0,aw,ah);
  S.source=src;S.pixels=pixels;S.a=C.analyze(pixels.data,aw,ah);
  const display=makeCanvas(src.width,src.height),dx=display.getContext("2d");dx.drawImage(src,0,0);
  S.displayPixels=dx.getImageData(0,0,display.width,display.height);
  S.art={...art,width:iw,height:ih};
  if(!S.art.palette)Object.assign(S.art,{palette:C.palette(pixels.data),brightness:S.a.brightness,contrast:S.a.contrast,detail:S.a.detail});
  S.col=Math.floor(C.COLS/2);S.row=Math.floor(C.ROWS/2)-1;S.relief=null;S.cursor=false;
  canvas.width=src.width;canvas.height=src.height;
  canvas.setAttribute("aria-label","Explore "+S.art.title);
  $("artTitle").textContent=S.art.title;
  $("artMeta").textContent=[S.art.type,S.art.culture].filter(Boolean).join(" · ");
  $("artArtist").textContent=[S.art.artist,S.art.date].filter(Boolean).join(" · ");
  $("description").textContent=C.describe(S.a,S.art.palette,iw,ih);
  $("medium").textContent=S.art.medium||"";
  $("curator").textContent=S.art.description|| (S.art.source?"The museum record does not include a longer description.":"This image was processed entirely in your browser. It has not been uploaded to a server.");
  $("sourceLink").hidden=!S.art.source;
  if(S.art.source)$("sourceLink").href=S.art.source;
  $("shareBtn").hidden=!S.art.source;
  $("saveBtn").hidden=!S.art.source;
  if(S.art.source)history.replaceState(null,"","#art="+encodeURIComponent(S.art.id));
  else history.replaceState(null,"",location.pathname+location.search);
  renderPalette();updateSaved();recompose();setView(S.view);updateCell(false);renderGallery();renderStudioPalette();
  S.quiz=null;document.querySelectorAll("[data-answer]").forEach(b=>b.disabled=true);
  $("quizResult").textContent="Start by playing a note.";
  announce("Opened "+S.art.title+(S.art.artist?" by "+S.art.artist:""));
  if(scroll){$("explore").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});canvas.focus({preventScroll:true});}
  return true;
 }catch(e){if(token===S.token)notice(e.message);return false;}
}
function renderPalette(){
 $("palette").replaceChildren();$("paletteLegend").replaceChildren();
 for(const p of S.art.palette){
  const b=document.createElement("button");b.style.background=p.hex;b.style.flex=String(Math.max(.03,p.share));
  const label=p.name+", "+Math.round(p.share*100)+"%";
  b.title=label+" — use in studio";b.setAttribute("aria-label",label+". Use this color in the studio.");
  b.addEventListener("click",()=>{setBrush(p.hex);notice(p.name+" selected as your studio brush color.");});
  $("palette").appendChild(b);
  const s=document.createElement("span"),i=document.createElement("i");i.style.background=p.hex;s.append(i,document.createTextNode(label));$("paletteLegend").appendChild(s);
 }
}
function setView(view){
 S.view=view;
 document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===view)));
 $("frame").hidden=view==="relief";$("reliefStage").hidden=view!=="relief";
 $("viewOptions").hidden=view==="original";
 $("contourOptions").hidden=view!=="contour";$("reliefOptions").hidden=view!=="relief";$("visionOptions").hidden=view!=="vision";
 if(!S.a)return;
 const a=S.a;S.base=makeCanvas(canvas.width,canvas.height);const b=S.base.getContext("2d");
 if(view==="contour"){
  const mask=C.contourMask(a,Number($("sensitivity").value)),c=makeCanvas(a.w,a.h),x=c.getContext("2d"),im=x.createImageData(a.w,a.h);
  for(let i=0;i<mask.length;i++){const v=mask[i]?0:1;im.data[i*4]=v?250:36;im.data[i*4+1]=v?246:45;im.data[i*4+2]=v?235:36;im.data[i*4+3]=255;}
  x.putImageData(im,0,0);b.drawImage(c,0,0,c.width?canvas.width:0,canvas.height);
 }else if(view==="vision"){
  const p=S.displayPixels;b.putImageData(new ImageData(C.visionColors(p.data,$("visionType").value,$("visionMode").value==="enhance"),p.width,p.height),0,0);
 }else b.drawImage(S.source,0,0);
 if(view==="relief")drawRelief();
 draw();
}
function draw(){
 if(!S.base)return;
 ctx.drawImage(S.base,0,0);
 const w=canvas.width,h=canvas.height,lw=Math.max(1.5,w/400);
 if($("showGrid").checked){
  ctx.strokeStyle="rgba(255,255,255,.48)";ctx.lineWidth=lw/1.5;ctx.beginPath();
  for(let c=1;c<C.COLS;c++){ctx.moveTo(c*w/C.COLS,0);ctx.lineTo(c*w/C.COLS,h);}
  for(let r=1;r<C.ROWS;r++){ctx.moveTo(0,r*h/C.ROWS);ctx.lineTo(w,r*h/C.ROWS);}ctx.stroke();
 }
 if($("showThirds").checked){
  ctx.strokeStyle="#ffcf70";ctx.lineWidth=lw*1.3;ctx.beginPath();
  for(let i=1;i<3;i++){ctx.moveTo(i*w/3,0);ctx.lineTo(i*w/3,h);ctx.moveTo(0,i*h/3);ctx.lineTo(w,i*h/3);}ctx.stroke();
 }
 if(S.playCol>=0){
  const x=S.playCol*w/C.COLS;ctx.fillStyle="rgba(255,248,220,.25)";ctx.fillRect(x,0,w/C.COLS,h);
  ctx.fillStyle="#fff8df";ctx.fillRect(x,0,lw*1.5,h);
  for(const e of S.score.events.filter(e=>e.col===S.playCol&&e.layer!=="bass")){
   ctx.beginPath();ctx.arc((e.col+.5)*w/C.COLS,(e.row+.5)*h/C.ROWS,w/85,0,Math.PI*2);ctx.fillStyle="#ed9b72";ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=lw;ctx.stroke();
  }
 }
 if(S.cursor){
  const x=S.col*w/C.COLS,y=S.row*h/C.ROWS;
  ctx.strokeStyle="#17251e";ctx.lineWidth=lw*3;ctx.strokeRect(x+lw,y+lw,w/C.COLS-2*lw,h/C.ROWS-2*lw);
  ctx.strokeStyle="#fff";ctx.lineWidth=lw*1.5;ctx.strokeRect(x+lw,y+lw,w/C.COLS-2*lw,h/C.ROWS-2*lw);
 }
}
function recompose(){
 if(!S.a)return;
 if(S.playing)stop();
 S.score=C.compose(S.a,options());drawScore();
 $("mappingHelp").textContent=($("mapping").value==="position"?"The scan moves from left to right. Higher parts of the image play higher notes.":"The scan moves from left to right. Brighter parts of the image play higher notes.")+" Warm, green, and cool colors have different timbres. The most distinctive regions are selected in each column.";
}
function drawScore(){
 if(!S.score)return;
 const c=$("scoreCanvas"),w=c.clientWidth||600,h=30,dpr=window.devicePixelRatio||1;
 c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);const x=c.getContext("2d");x.scale(dpr,dpr);
 const notes=S.score.events.map(e=>e.midi),lo=Math.min(...notes),hi=Math.max(...notes);
 for(const e of S.score.events){
  x.fillStyle=e.col===S.playCol?"#ffd0ae":e.col<S.playCol?"#ed9b72":"rgba(245,241,232,.43)";
  const px=e.col/C.COLS*w,py=3+(1-(e.midi-lo)/Math.max(1,hi-lo))*(h-8);
  x.fillRect(px,py,Math.max(3,w/C.COLS-4),e.layer==="bass"?2:3);
 }
}
function getRelief(){
 if(!S.relief)S.relief=C.reliefGrid(S.a,{depth:Number($("depth").value),aspect:S.art.width/S.art.height});
 return S.relief;
}
function drawRelief(){
 if(!S.a)return;
 const c=$("reliefCanvas"),dpr=window.devicePixelRatio||1;
 const w=c.clientWidth||650,h=c.clientHeight||440;c.width=w*dpr;c.height=h*dpr;
 const x=c.getContext("2d");x.scale(dpr,dpr);x.clearRect(0,0,w,h);
 const g=getRelief(),angle=Number($("rotation").value)*Math.PI/180;
 const project=(u,v,z)=>{
  const X=(u-.5)*g.width,Y=(v-.5)*g.height;
  return [X*Math.cos(angle)-Y*Math.sin(angle),(X*Math.sin(angle)+Y*Math.cos(angle))*.62-z*1.65];
 };
 const corners=[project(0,0,0),project(1,0,0),project(1,1,0),project(0,1,0),project(0,0,15),project(1,1,15),project(0,1,15),project(1,0,15)];
 const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const scale=Math.min((w-35)/(maxX-minX),(h-35)/(maxY-minY));
 const P=(u,v,z)=>{const p=project(u,v,z);return [w/2+(p[0]-(minX+maxX)/2)*scale,h/2+(p[1]-(minY+maxY)/2)*scale];};
 const poly=(pts,color)=>{x.beginPath();pts.forEach((p,i)=>i?x.lineTo(...p):x.moveTo(...p));x.closePath();x.fillStyle=color;x.fill();x.strokeStyle=color;x.lineWidth=.6;x.stroke();};
 const edges=[];
 for(let i=0;i<g.nx-1;i++){edges.push([[i/(g.nx-1),0],[ (i+1)/(g.nx-1),0]]);edges.push([[i/(g.nx-1),1],[(i+1)/(g.nx-1),1]]);}
 for(let j=0;j<g.ny-1;j++){edges.push([[0,j/(g.ny-1)],[0,(j+1)/(g.ny-1)]]);edges.push([[1,j/(g.ny-1)],[1,(j+1)/(g.ny-1)]]);}
 const hz=(u,v)=>g.z[Math.round(v*(g.ny-1))*g.nx+Math.round(u*(g.nx-1))];
 for(const [a,b] of edges)poly([P(...a,hz(...a)),P(...b,hz(...b)),P(...b,0),P(...a,0)],"#a99573");
 const quads=[];
 for(let y=0;y<g.ny-1;y++)for(let i=0;i<g.nx-1;i++){
  const points=[[i,y],[i+1,y],[i+1,y+1],[i,y+1]].map(([xx,yy])=>P(xx/(g.nx-1),yy/(g.ny-1),g.z[yy*g.nx+xx]));
  const z=g.z[y*g.nx+i],dz=(g.z[y*g.nx+i+1]-z)+(g.z[(y+1)*g.nx+i]-z);
  const shade=C.clamp(.66+(z-2)/30+dz*.055,.38,1);
  const lum=S.a.lum[Math.min(S.a.h-1,Math.floor(y/g.ny*S.a.h))*S.a.w+Math.min(S.a.w-1,Math.floor(i/g.nx*S.a.w))];
  const color=C.hex([235,216,183].map(v=>v*C.clamp(.72+(z-2)/28+dz*.16,.45,1)*(.88+.12*lum)));
  quads.push({points,color,depth:points.reduce((s,p)=>s+p[1],0)/4});
 }
 quads.sort((a,b)=>a.depth-b.depth);
 for(const q of quads)poly(q.points,q.color);
}
function updateCell(sound=true){
 if(!S.a)return;
 const c=S.a.cells[S.row*C.COLS+S.col],text=C.describeCell(S.a,S.col,S.row);
 $("cellInfo").textContent=text;$("cellColor").style.background=c.hex;
 $("cellPosition").textContent=(S.col+1)+" / "+(S.row+1);
 $("cellPosition").title="Column "+(S.col+1)+" of 16, row "+(S.row+1)+" of 8";
 if(sound){
  S.cursor=true;
  const pitch=C.cellMidi(c,S.row,$("scale").value,$("mapping").value);
  const e=C.compose({...S.a},{...options(),texture:"simple"}).events.find(e=>e.col===S.col&&e.layer!=="bass");
  const {h,chroma}=C.rgbToHsl(...c.rgb);
  const wave=chroma<.1?"sine":(h<75||h>=330)?"triangle":h<195?"sine":"square";
  single({midi:pitch,pan:S.col/(C.COLS-1)*1.6-.8,wave,velocity:.12+.1*c.lum});
  if($("speakCells").checked)speak(text);else announce(text);
  if(navigator.vibrate&&S.touch){try{navigator.vibrate(Math.round(10+40*c.lum));}catch{}}
 }
 draw();
}
function move(dir){
 if(!S.a)return;
 if(S.playing)stop();
 if(dir==="up")S.row=Math.max(0,S.row-1);
 if(dir==="down")S.row=Math.min(C.ROWS-1,S.row+1);
 if(dir==="left")S.col=Math.max(0,S.col-1);
 if(dir==="right")S.col=Math.min(C.COLS-1,S.col+1);
 updateCell(true);
}
function updateSaved(){
 const saved=S.art&&S.saved.has(S.art.id);
 $("saveBtn").textContent=saved?"★ Saved":"☆ Save";$("saveBtn").setAttribute("aria-pressed",String(!!saved));
}
function renderGallery(){
 const q=$("search").value.trim().toLowerCase(),f=$("filter").value,sort=$("sort").value;
 let list=S.arts.filter(a=>{
  if(f==="saved"&&!S.saved.has(a.id))return false;
  if((f==="Painting"||f==="Print")&&a.type!==f)return false;
  const hay=[a.title,a.artist,a.culture,a.date,a.medium,...a.palette.map(p=>p.name)].join(" ").toLowerCase();
  return !q||q.split(/\s+/).every(t=>hay.includes(t));
 });
 if(sort==="similar"&&S.art)list.sort((a,b)=>C.similarity(S.art,b)-C.similarity(S.art,a));
 if(sort==="oldest")list.sort((a,b)=>(a.year??0)-(b.year??0));
 if(sort==="bright")list.sort((a,b)=>b.brightness-a.brightness);
 $("resultCount").textContent=list.length+" "+(list.length===1?"artwork":"artworks")+(list.length>S.limit?" · showing "+S.limit:"");
 const gallery=$("gallery");gallery.replaceChildren();
 if(!list.length){const p=document.createElement("p");p.className="empty";p.textContent=f==="saved"&&!q?"No saved artworks yet. Use Save in the explorer to keep a work here.":"No artworks match your search. Try another artist, culture, or color.";gallery.appendChild(p);}
 for(const a of list.slice(0,S.limit)){
  const b=document.createElement("button");b.className="art-card"+(S.art?.id===a.id?" active":"");b.dataset.id=a.id;
  const mini=a.palette.map(p=>'<i style="background:'+p.hex+';flex:'+p.share+'"></i>').join("");
  b.innerHTML='<span class="thumb"><img loading="lazy" src="'+C.escapeHTML(a.image)+'" alt=""><span class="mini" aria-hidden="true">'+mini+'</span></span><strong>'+C.escapeHTML(a.title)+'</strong><span class="by">'+C.escapeHTML(a.artist)+(a.date?" · "+C.escapeHTML(a.date):"")+'</span>';
  b.addEventListener("click",()=>selectArt(a,{scroll:true}));gallery.appendChild(b);
 }
 $("moreBtn").hidden=list.length<=S.limit;
}
async function exportFile(type){
 if(!S.a)return;
 const name="resona-"+slug();
 try{
  if(type==="wav"){
   notice("Rendering audio…");
   const score=C.compose(S.a,options()),rate=44100;
   const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
   if(!OAC)throw new Error("Audio export is not supported in this browser.");
   const ac=new OAC(2,Math.ceil(score.duration*rate),rate);
   const comp=ac.createDynamicsCompressor();comp.connect(ac.destination);
   score.events.forEach(e=>tone(ac,comp,e,e.time+.01));
   const result=await ac.startRendering();
   download(C.encodeWAV([result.getChannelData(0),result.getChannelData(1)],rate),name+".wav","audio/wav");
  }else if(type==="midi"){
   download(C.encodeMIDI(C.compose(S.a,options()),options().tempo),name+".mid","audio/midi");
  }else if(type==="stl"){
   download(C.encodeSTL(C.reliefTriangles(getRelief())),name+".stl","model/stl");
  }else if(type==="svg"){
   download(C.contourSVG(S.a,C.contourMask(S.a,Number($("sensitivity").value)),S.art.title),name+".svg","image/svg+xml");
  }else if(type==="png"){
   const c=S.view==="relief"?$("reliefCanvas"):S.base;
   await new Promise((resolve,reject)=>c.toBlob(b=>{if(b){download(b,name+".png","image/png");resolve();}else reject(new Error("Could not export image."));},"image/png"));
  }else if(type==="txt"){
   let text=descriptionText()+"\n\n";
   if(S.art.source)text+="Museum description: "+(S.art.description||"Not provided.")+"\nSource: "+S.art.source+"\nCleveland Museum of Art — CC0\n\n";
   text+="Region-by-region guide\n";
   for(let r=0;r<C.ROWS;r++)for(let c=0;c<C.COLS;c++)text+="Row "+(r+1)+", column "+(c+1)+" — "+C.describeCell(S.a,c,r)+"\n";
   download(text,name+".txt","text/plain;charset=utf-8");
  }
  notice("Downloaded "+({wav:"WAV audio",midi:"MIDI music",stl:"3D-printable STL relief (120 mm on its longest side)",svg:"contour SVG",png:"PNG image",txt:"description guide"}[type])+". ");
 }catch(e){notice(e.message);}
}

// Sounding studio
function setBrush(color){$("brushColor").value=color;renderStudioPalette();}
function renderStudioPalette(){
 if(!S.art)return;
 $("studioPalette").replaceChildren();
 for(const p of S.art.palette){
  const b=document.createElement("button");b.style.background=p.hex;b.title=p.name;b.setAttribute("aria-label","Use "+p.name);b.setAttribute("aria-pressed",String($("brushColor").value===p.hex));
  b.addEventListener("click",()=>{$("brushTool").value="paint";setBrush(p.hex);});$("studioPalette").appendChild(b);
 }
}
function remember(){
 S.studioHistory.push(sctx.getImageData(0,0,studio.width,studio.height));
 if(S.studioHistory.length>15)S.studioHistory.shift();
}
function clearStudio(trace=false,record=true){
 if(record)remember();
 sctx.fillStyle="#fffdf7";sctx.fillRect(0,0,studio.width,studio.height);
 if(trace&&S.a){
  const a=S.a,c=makeCanvas(a.w,a.h),x=c.getContext("2d"),im=x.createImageData(a.w,a.h),mask=C.contourMask(a,Number($("sensitivity").value));
  for(let i=0;i<mask.length;i++)if(mask[i]){im.data[i*4]=170;im.data[i*4+1]=165;im.data[i*4+2]=150;im.data[i*4+3]=150;}
  x.putImageData(im,0,0);
  const k=Math.min(studio.width/S.art.width,studio.height/S.art.height),w=S.art.width*k,h=S.art.height*k;
  sctx.drawImage(c,(studio.width-w)/2,(studio.height-h)/2,w,h);
 }
 S.painted=false;
}
let drawing=false,lastPoint=null,lastSound=0;
function studioSound(p,force=false){
 const now=performance.now();if(!force&&now-lastSound<140)return;lastSound=now;
 const color=C.fromHex($("brushTool").value==="erase"?"#fffdf7":$("brushColor").value);
 const c={rgb:color,lum:C.luminance(...color)},row=Math.min(7,Math.floor(p.y/studio.height*8));
 const {h,chroma}=C.rgbToHsl(...color);
 single({midi:C.cellMidi(c,row,$("scale").value,$("mapping").value),pan:p.x/studio.width*1.6-.8,wave:chroma<.1?"sine":(h<75||h>=330)?"triangle":h<195?"sine":"square"});
}
function paint(a,b){
 sctx.strokeStyle=sctx.fillStyle=$("brushTool").value==="erase"?"#fffdf7":$("brushColor").value;
 sctx.lineWidth=Number($("brushSize").value);sctx.lineCap="round";sctx.lineJoin="round";
 sctx.beginPath();sctx.moveTo(a.x,a.y);sctx.lineTo(b.x,b.y);sctx.stroke();
 sctx.beginPath();sctx.arc(b.x,b.y,sctx.lineWidth/2,0,Math.PI*2);sctx.fill();S.painted=true;
}
function point(e,c=studio){const r=c.getBoundingClientRect();return {x:C.clamp((e.clientX-r.left)/r.width)*c.width,y:C.clamp((e.clientY-r.top)/r.height)*c.height};}
studio.addEventListener("pointerdown",e=>{if(e.button!==0)return;e.preventDefault();studio.focus({preventScroll:true});studio.setPointerCapture(e.pointerId);remember();drawing=true;lastPoint=point(e);paint(lastPoint,lastPoint);studioSound(lastPoint,true);});
studio.addEventListener("pointermove",e=>{if(!drawing)return;const p=point(e);paint(lastPoint,p);lastPoint=p;studioSound(p);});
for(const ev of ["pointerup","pointercancel","lostpointercapture"])studio.addEventListener(ev,()=>{drawing=false;lastPoint=null;});
studio.addEventListener("keydown",e=>{
 const dirs={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
 if(dirs[e.key]){
  e.preventDefault();const old={x:(S.sx+.5)*studio.width/16,y:(S.sy+.5)*studio.height/8};
  S.sx=C.clamp(S.sx+dirs[e.key][0],0,15);S.sy=C.clamp(S.sy+dirs[e.key][1],0,7);
  const p={x:(S.sx+.5)*studio.width/16,y:(S.sy+.5)*studio.height/8};
  if(e.shiftKey){remember();paint(old,p);}
  studioSound(p,true);announce(C.positionName(S.sx,S.sy)+(e.shiftKey?", painted":""));
 }else if(e.key===" "||e.key==="Enter"){
  e.preventDefault();remember();const p={x:(S.sx+.5)*studio.width/16,y:(S.sy+.5)*studio.height/8};paint(p,p);studioSound(p,true);announce("Painted "+C.positionName(S.sx,S.sy));
 }
});
$("brushColor").addEventListener("input",renderStudioPalette);
$("brushSize").addEventListener("input",()=>$("brushOut").textContent=$("brushSize").value);
$("studioBlank").onclick=()=>clearStudio(false);
$("studioTrace").onclick=()=>clearStudio(true);
$("studioUndo").onclick=()=>{const im=S.studioHistory.pop();if(im)sctx.putImageData(im,0,0);else announce("Nothing to undo.");};
$("studioSave").onclick=()=>studio.toBlob(b=>download(b,"resona-studio.png","image/png"),"image/png");
$("studioExplore").onclick=()=>selectArt({id:"studio",title:"My studio creation",artist:"",date:"",type:"Personal artwork",culture:""},{source:studio,scroll:true});

// Explorer events
canvas.addEventListener("pointerdown",e=>{
 if(!S.a)return;if(S.playing)stop();
 const p=point(e,canvas);S.touch=e.pointerType==="touch";
 S.col=Math.min(C.COLS-1,Math.floor(p.x/canvas.width*C.COLS));S.row=Math.min(C.ROWS-1,Math.floor(p.y/canvas.height*C.ROWS));updateCell(true);
});
canvas.addEventListener("keydown",e=>{
 const d={ArrowUp:"up",ArrowDown:"down",ArrowLeft:"left",ArrowRight:"right"};
 if(d[e.key]){e.preventDefault();S.touch=false;move(d[e.key]);}
 else if(e.key===" "){e.preventDefault();play();}
 else if(e.key==="Enter"){e.preventDefault();speak(C.describeCell(S.a,S.col,S.row));}
 else if(e.key==="Home"||e.key==="End"){e.preventDefault();S.col=e.key==="Home"?0:C.COLS-1;updateCell(true);}
});
document.querySelectorAll("[data-move]").forEach(b=>b.onclick=()=>move(b.dataset.move));
document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>setView(b.dataset.view));
document.querySelectorAll("[data-export]").forEach(b=>b.onclick=()=>exportFile(b.dataset.export));
$("playBtn").onclick=play;
$("readBtn").onclick=()=>{if(S.a)speak(descriptionText());};
$("stopSpeech").onclick=stopSpeech;
$("volume").oninput=()=>{if(S.master)S.master.gain.value=Number($("volume").value)/100;};
for(const id of ["showGrid","showThirds"])$(id).onchange=draw;
for(const id of ["scale","mapping","texture","tempo","bass"])$(id).addEventListener("input",()=>{$("tempoOut").textContent=$("tempo").value+" BPM";recompose();});
$("sensitivity").oninput=()=>setView(S.view);
$("visionType").onchange=()=>setView(S.view);$("visionMode").onchange=()=>setView(S.view);
$("depth").oninput=()=>{S.relief=null;$("depthOut").textContent=$("depth").value+" mm";if(S.view==="relief")drawRelief();};
$("rotation").oninput=drawRelief;
$("saveBtn").onclick=()=>{if(!S.art?.source)return;const id=S.art.id;S.saved.has(id)?S.saved.delete(id):S.saved.add(id);store();updateSaved();renderGallery();};
$("shareBtn").onclick=async()=>{
 const url=location.origin+location.pathname+"#art="+encodeURIComponent(S.art.id);
 try{await navigator.clipboard.writeText(url);notice("Link copied.");}catch{notice("Copy this link: "+url);}
};
$("uploadLabel").addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();$("upload").click();}});
// Let the actual file input receive keyboard focus.
$("uploadLabel").removeAttribute("tabindex");
async function openFile(file){
 if(!file)return;
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)){notice("Please choose a PNG, JPEG, or WebP image.");return;}
 if(file.size>15*1024*1024){notice("Please choose an image smaller than 15 MB.");return;}
 const url=URL.createObjectURL(file);
 try{
  const im=await loadImage(url);
  if(im.naturalWidth*im.naturalHeight>60000000)throw new Error("This image is too large. Please use an image under 60 megapixels.");
  await selectArt({id:"upload",title:file.name.replace(/\.[^.]+$/,""),artist:"",date:"",type:"Your image",culture:""},{source:im,scroll:true});
 }catch(e){notice(e.message);}finally{URL.revokeObjectURL(url);$("upload").value="";}
}
$("upload").onchange=e=>openFile(e.target.files[0]);
document.querySelector(".stage").addEventListener("dragover",e=>e.preventDefault());
document.querySelector(".stage").addEventListener("drop",e=>{e.preventDefault();openFile(e.dataTransfer.files[0]);});
for(const id of ["search","filter","sort"])$(id).addEventListener("input",()=>{S.limit=12;renderGallery();});
$("moreBtn").onclick=()=>{S.limit+=12;renderGallery();};
function setContrast(on){document.body.classList.toggle("high-contrast",on);$("contrastBtn").setAttribute("aria-pressed",String(on));try{localStorage.setItem("resona-contrast",on?"1":"0");}catch{}}
$("contrastBtn").onclick=()=>setContrast(!document.body.classList.contains("high-contrast"));
try{if(localStorage.getItem("resona-contrast")==="1")setContrast(true);}catch{}
function sequence(events){
 stop();try{const ac=audio();S.active=events.map((e,i)=>tone(ac,S.master,{duration:.65,velocity:.17,wave:"sine",pan:0,...e},ac.currentTime+.03+i*.75));}catch(e){notice(e.message);}
}
document.querySelectorAll("[data-lesson]").forEach(b=>b.onclick=()=>{
 const n=Number(b.dataset.lesson);
 if(n===0)sequence([{midi:60,pan:-.9},{midi:60,pan:0},{midi:60,pan:.9}]);
 if(n===1)sequence([{midi:76},{midi:64},{midi:52}]);
 if(n===2)sequence([{midi:60,wave:"triangle"},{midi:60,wave:"sine"},{midi:60,wave:"square"}]);
});
$("goRelief").onclick=()=>setView("relief");
$("quizPlay").onclick=()=>{
 if(!S.a)return;
 const top=Math.random()<.5;
 const rows=top?[0,1]:[6,7],row=rows[Math.floor(Math.random()*2)],col=Math.floor(Math.random()*C.COLS);
 S.quiz={answer:top?"top":"bottom",row,col,answered:false};
 sequence([{midi:C.cellMidi(S.a.cells[row*C.COLS+col],row,$("scale").value,"position")}]);
 document.querySelectorAll("[data-answer]").forEach(b=>b.disabled=false);
 $("quizResult").textContent="Listen, then choose top or bottom.";
};
document.querySelectorAll("[data-answer]").forEach(b=>b.onclick=()=>{
 if(!S.quiz||S.quiz.answered)return;
 S.quiz.answered=true;
 $("quizResult").textContent=(b.dataset.answer===S.quiz.answer?"Correct. ":"Not quite. ")+"The note came from the "+C.describeCell(S.a,S.quiz.col,S.quiz.row);
 document.querySelectorAll("[data-answer]").forEach(x=>x.disabled=true);
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){stop();stopSpeech();}});
let resizeTimer;window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{drawScore();if(S.view==="relief")drawRelief();},150);});
window.addEventListener("hashchange",()=>{const m=location.hash.match(/^#art=(.+)$/);if(m){const a=S.arts.find(a=>a.id===m[1]);if(a&&a.id!==S.art?.id)selectArt(a);}});

async function init(){
 clearStudio(false,false);
 try{
  const r=await fetch("./data/artworks.json");if(!r.ok)throw new Error("The collection could not be loaded.");
  S.arts=(await r.json()).artworks;
  const id=location.hash.startsWith("#art=")?location.hash.slice(5):null;
  await selectArt(S.arts.find(a=>a.id===id)||S.arts[0]);
  document.body.dataset.ready="true";
 }catch(e){notice(e.message);$("artMeta").textContent="Unable to load the collection";}
}
init();

