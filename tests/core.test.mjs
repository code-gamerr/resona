import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import * as C from "../core.js";

function image(fn,w=64,h=32){
 const d=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;d.set([...fn(x,y),255],i);}
 return C.analyze(d,w,h);
}
const split=image(x=>x<32?[220,30,30]:[20,40,210]);

test("collection contains verified CC0 museum files",()=>{
 const root=new URL("../",import.meta.url);
 const {artworks}=JSON.parse(fs.readFileSync(new URL("data/artworks.json",root)));
 assert.equal(artworks.length,35);
 assert.equal(new Set(artworks.map(a=>a.id)).size,artworks.length);
 for(const a of artworks){
  assert.equal(a.license,"CC0 1.0");assert.match(a.source,/clevelandart\.org/);
  const b=fs.readFileSync(new URL(a.image,root));
  assert.equal(crypto.createHash("sha256").update(b).digest("hex"),a.sha256);
  assert.ok(Math.abs(a.palette.reduce((s,p)=>s+p.share,0)-1)<.01);
 }
});
test("analysis measures colors and boundaries",()=>{
 assert.equal(split.cells[0].color,"red");
 assert.ok(["blue","dark blue"].includes(split.cells[15].color));
 assert.ok(split.detail>0);
 const flat=image(()=>[255,255,255]);
 assert.equal(flat.detail,0);assert.ok(flat.brightness>.99);
 assert.equal(C.contourMask(flat).reduce((a,b)=>a+b,0),0);
 assert.throws(()=>C.analyze(new Uint8ClampedArray(4),2,2));
});
test("palette handles uniform and multicolor images",()=>{
 const d=new Uint8ClampedArray([255,0,0,255,255,0,0,255,0,0,255,255]);
 assert.equal(C.palette(d).length,2);
 assert.equal(C.palette(new Uint8ClampedArray([10,10,10,255])).length,1);
});
test("music is deterministic and follows spatial mapping",()=>{
 const a=C.compose(split),b=C.compose(split);
 assert.deepEqual(a,b);
 for(const e of a.events){
  assert.ok(e.time>=0&&e.time<a.duration);
  assert.ok(e.midi>=0&&e.midi<=127);
  assert.ok(Math.abs(e.pan)<=1);
 }
 assert.ok(C.cellMidi(split.cells[0],0)>C.cellMidi(split.cells[0],7));
 assert.ok(a.events.find(e=>e.col===0).pan<0);
 assert.ok(a.events.find(e=>e.col===15).pan>0);
 const simple=C.compose(split,{texture:"simple",bass:false});
 assert.equal(simple.events.length,16);
 const other=image(()=>[240,240,240]);
 assert.notDeepEqual(a.events,C.compose(other).events);
});
test("similarity is symmetric and highest for identical features",()=>{
 const a={palette:[{hex:"#ff0000",share:1}],brightness:.5,contrast:.2,detail:.02};
 const b={palette:[{hex:"#0000ff",share:1}],brightness:.3,contrast:.1,detail:.01};
 assert.equal(C.similarity(a,a),1);assert.ok(C.similarity(a,b)<1);
 assert.ok(Math.abs(C.similarity(a,b)-C.similarity(b,a))<1e-12);
});
test("color transformations preserve alpha and neutral colors",()=>{
 const d=new Uint8ClampedArray([128,128,128,77,255,0,0,255]);
 for(const t of Object.keys(C.VISION))for(const enhance of [false,true]){
  const o=C.visionColors(d,t,enhance);
  assert.deepEqual([...o.slice(0,3)].map(Math.round),[128,128,128]);
  assert.equal(o[3],77);assert.equal(o[7],255);
 }
});
test("tactile STL is a closed mesh with outward orientation",()=>{
 const g=C.reliefGrid(split,{depth:6,aspect:2});
 const tris=C.reliefTriangles(g),buf=C.encodeSTL(tris);
 assert.equal(new DataView(buf).getUint32(80,true),tris.length);
 assert.equal(buf.byteLength,84+50*tris.length);
 const edges=new Map();let volume=0;
 for(const t of tris){
  for(let i=0;i<3;i++){
   const a=t[i].join(","),b=t[(i+1)%3].join(","),k=a+"|"+b;
   edges.set(k,(edges.get(k)||0)+1);
  }
  const [a,b,c]=t;
  volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
 }
 assert.ok(volume>0,"positive volume indicates outward winding");
 for(const [k,n] of edges){const [a,b]=k.split("|");assert.equal(n,1);assert.equal(edges.get(b+"|"+a),1);}
});
test("audio and vector exports have valid structure",()=>{
 const wav=C.encodeWAV([new Float32Array([0,.5,-.5]),new Float32Array([0,1,-1])],44100);
 const v=new DataView(wav);
 assert.equal(Buffer.from(wav.slice(0,4)).toString(),"RIFF");
 assert.equal(v.getUint32(40,true),12);
 const mid=C.encodeMIDI(C.compose(split),100);
 assert.equal(Buffer.from(mid.slice(0,4)).toString(),"MThd");
 assert.equal(Buffer.from(mid.slice(14,18)).toString(),"MTrk");
 assert.equal(new DataView(mid.buffer).getUint32(18),mid.length-22);
 const svg=C.contourSVG(split,C.contourMask(split),'<script>&');
 assert.ok(svg.includes("&lt;script&gt;&amp;"));assert.ok(!svg.includes("<script>"));
});

