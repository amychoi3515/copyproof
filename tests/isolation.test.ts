import {test} from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { browserLauncher,isolatedOutput,verifyIsolation } from "../src/isolation.js";

test("OS isolation blocks raw TCP/UDP over IPv4/IPv6 independent of URL validation",{timeout:10000},async()=>{
  await verifyIsolation();
  const output=await isolatedOutput(process.execPath,["-e",`
    const net=require('node:net'),dgram=require('node:dgram');
    const hosts=['127.0.0.1','::1','169.254.169.254','10.0.0.1','93.184.215.14'];
    Promise.all(hosts.map(host=>new Promise((resolve,reject)=>{
      const s=net.connect({host,port:80});
      s.setTimeout(300,()=>{s.destroy();reject(Error('socket was not denied'));});
      s.on('connect',()=>{s.destroy();reject(Error('network bypass'));});
      s.on('error',e=>['EPERM','EACCES','ENETUNREACH','EHOSTUNREACH','ECONNREFUSED'].includes(e.code)?resolve():reject(e));
    })).concat(['udp4','udp6'].map(type=>new Promise((resolve,reject)=>{
      const s=dgram.createSocket(type);s.on('error',e=>{s.close();['EPERM','EACCES','ENETUNREACH','EHOSTUNREACH'].includes(e.code)?resolve():reject(e);});
      s.send('blocked',53,type==='udp4'?'169.254.169.254':'fd00::1',e=>{
        s.close();e?resolve():reject(Error('UDP was not denied'));
      });
    })))).then(()=>console.log('blocked'),()=>process.exit(1));
  `],3000);
  assert.equal(output.trim(),"blocked");
});

test("actual Chromium without request interception cannot contact a host loopback sentinel",{timeout:15000},async()=>{
  let hits=0;
  const sentinel=createServer((_req,res)=>{hits++;res.end("bypass");});
  await new Promise<void>(resolve=>sentinel.listen(0,"127.0.0.1",resolve));
  const launcher=await browserLauncher(chromium.executablePath());
  let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
  try{
    browser=await chromium.launch({executablePath:launcher.path,timeout:6000});
    const page=await browser.newPage();
    const port=(sentinel.address() as {port:number}).port;
    await assert.rejects(()=>page.goto(`http://127.0.0.1:${port}`,{timeout:1000}));
    assert.equal(hits,0,"No Playwright route or URL filter was installed");
    const clean=await browser.newPage();
    await clean.setContent("<h1>Browser stays functional over pipes</h1>");
    assert.equal(await clean.textContent("h1"),"Browser stays functional over pipes");
  }finally{
    await browser?.close();await launcher.cleanup();
    await new Promise<void>(resolve=>sentinel.close(()=>resolve()));
  }
});
