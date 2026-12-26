import {test} from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.js";

test("egress rejects mixed/private DNS and DNS rebinding before opening a socket",async()=>{
  const f=await fixture();
  try{
    for(const addresses of [[{address:"127.0.0.1",family:4}],[{address:"93.184.215.14",family:4},{address:"::1",family:6}]]){
      const e=f.makeEgress(async()=>addresses);
      try{await assert.rejects(()=>e.get("https://fixture.example/"),/restricted network/);}finally{e.close();}
    }
    assert.equal(f.calls.length,0);
    let queries=0;
    const e=f.makeEgress(async()=>[{address:++queries===1?"93.184.215.14":"169.254.169.254",family:4}]);
    try{await e.get("https://fixture.example/");await assert.rejects(()=>e.get("https://fixture.example/data"),/restricted network/);}finally{e.close();}
    assert.equal(f.calls.length,1);assert.deepEqual(f.pins,["93.184.215.14"]);
    queries=0;
    const redirect=f.makeEgress(async()=>[{address:++queries===1?"93.184.215.14":"10.0.0.1",family:4}]);
    try{await assert.rejects(()=>redirect.document("https://fixture.example/redirect"),/restricted network/);}finally{redirect.close();}
  }finally{await f.close();}
});

test("relay enforces the six-socket concurrency cap and closes outstanding requests",async()=>{
  const f=await fixture();const e=f.makeEgress();
  const pending=Array.from({length:6},()=>e.get("https://fixture.example/hang").catch(error=>error));
  try{
    await assert.rejects(()=>e.get("https://fixture.example/data"),/concurrent request limit/);
    e.close();
    assert.ok((await Promise.all(pending)).every(error=>error instanceof Error));
  }finally{e.close();await f.close();}
});

test("egress enforces redirects, per-response bytes, aggregate bytes and request count",async()=>{
  const f=await fixture();
  try{
    for(const [path,pattern] of [["/loop",/redirect limit/],["/bad-redirect",/Local or literal/],["/big",/byte limit/]] as const){
      const e=f.makeEgress();try{await assert.rejects(()=>e.document("https://fixture.example"+path),pattern);}finally{e.close();}
    }
    const e=f.makeEgress();
    try{for(let i=0;i<5;i++)await e.get("https://fixture.example/medium");await assert.rejects(()=>e.get("https://fixture.example/medium"));}finally{e.close();}
    const b=f.makeEgress();
    try{for(let i=0;i<40;i++)await b.get("https://fixture.example/data");await assert.rejects(()=>b.get("https://fixture.example/data"),/request limit/);}finally{b.close();}
  }finally{await f.close();}
});

test("page deadline cancels hanging requests and DNS",{timeout:12000},async()=>{
  const f=await fixture();const e=f.makeEgress();const d=f.makeEgress(()=>new Promise(()=>{}));
  try{await Promise.all([assert.rejects(()=>e.get("https://fixture.example/hang")),assert.rejects(()=>d.get("https://fixture.example/"),/DNS resolution timed out/)]);}finally{e.close();d.close();await f.close();}
});
