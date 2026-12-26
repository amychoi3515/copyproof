import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

function luminance(hex:string) {
 const normalized=hex.replace("#","");
 const channels=[0,2,4].map(p=>parseInt(normalized.slice(p,p+2),16)/255)
   .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
 return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
}
function contrast(fg:string,bg:string) {
 const [a,b]=[luminance(fg),luminance(bg)].sort((a,b)=>b-a);
 return (a+0.05)/(b+0.05);
}
test("fixed editorial palette meets WCAG AA text and control contrast",async()=>{
 const html=await readFile("public/report.html","utf8");
 const root=[...html.matchAll(/:root\s*\{([^}]*)\}/g)].map(m=>m[1]);
 const palettes=root.filter(s=>s.includes("--ink:")).map(s=>Object.fromEntries([...s.matchAll(/--([\w-]+):\s*(#[\da-f]{6})\s*;/gi)].map(m=>[m[1],m[2]])));
 assert.equal(palettes.length,1);
 for(const palette of palettes){
  const textPairs=[
   ["ink","paper"],["ink","panel"],["muted","paper"],["muted","panel"],
   ["pass","paper"],["fail","paper"],["neutral","paper"],
   ["btn-text","btn-bg"],["btn-text","btn-hover"],
   ["paper","canvas"],["line","canvas"],
  ];
  for(const [fg,bg] of textPairs){
   const ratio=contrast(palette[fg],palette[bg]);
   assert.ok(ratio>=4.5,`${fg} on ${bg}: ${ratio}`);
  }
  for(const [fg,bg] of [["control","paper"],["control","panel"],["focus","paper"],["focus","panel"]]){
   const ratio=contrast(palette[fg],palette[bg]);assert.ok(ratio>=3,`${fg} on ${bg}: ${ratio}`);
  }
 }
});
