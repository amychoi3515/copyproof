import assert from "node:assert/strict";
import { createServer,request,type RequestOptions,type IncomingMessage } from "node:http";
import { readFile } from "node:fs/promises";
import { Egress,type Resolver } from "../src/egress.js";

export const allowed=["fixture.example","assets.example"];
export async function fixture(){
  const calls:string[]=[];
  const pins:string[]=[];
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url!,"https://fixture.example");
    const send=(type:string,body:string|Buffer)=>res.writeHead(200,{"Content-Type":type}).end(body);
    if(url.pathname==="/favicon.ico"){res.writeHead(204).end();return;}
    if(url.pathname==="/redirect"){res.writeHead(302,{Location:"/"}).end();return;}
    if(url.pathname==="/script-redirect"){res.writeHead(302,{Location:"/app.js"}).end();return;}
    if(url.pathname==="/bad-redirect"){res.writeHead(302,{Location:url.searchParams.get("to")??"http://169.254.169.254/"}).end();return;}
    if(url.pathname==="/loop"){res.writeHead(302,{Location:"/loop"}).end();return;}
    if(url.pathname==="/big"){send("text/plain","x".repeat(1_000_001));return;}
    if(url.pathname==="/medium"){send("text/plain","x".repeat(900_000));return;}
    if(url.pathname==="/hang")return;
    if(url.pathname==="/error"){send("text/html","<script>throw Error('render error')</script><p>Approved</p>");return;}
    if(url.pathname==="/post"){send("text/html","<p>Approved</p><script>fetch('/data',{method:'POST',body:'test'}).catch(()=>{})</script>");return;}
    if(url.pathname==="/worker"){send("text/html","<p>Approved</p><script>new Worker(URL.createObjectURL(new Blob(['fetch(\"http://127.0.0.1/\")'])))</script>");return;}
    if(url.pathname==="/frame"){send("text/html","<p>Approved</p><iframe src='/data'></iframe>");return;}
    if(url.pathname==="/socket"){send("text/html","<p>Approved</p><script>new WebSocket('wss://fixture.example/socket')</script>");return;}
    if(url.pathname==="/attack"){
      send("text/html",`<p>Approved</p><script>fetch(${JSON.stringify(url.searchParams.get("to"))}).catch(()=>{});</script>`);return;
    }
    if(url.pathname==="/many"){
      send("text/html","<p>Approved</p><script>(async()=>{for(let i=0;i<45;i++)await fetch('/data?i='+i)})()</script>");return;
    }
    if(url.pathname==="/style.css"){send("text/css",".hidden{display:none}");return;}
    if(url.pathname==="/data"){send("application/json",JSON.stringify({title:"Bonjour from JavaScript"}));return;}
    if(url.pathname==="/app.js"){send("text/javascript",await readFile("fixtures/app.js"));return;}
    if(url.pathname==="/"||url.pathname==="/script-page"||url.pathname==="/cdn-page"){
      let html=await readFile("fixtures/rendered.html","utf8");
      if(url.pathname==="/script-page")html=html.replace('/app.js','/script-redirect');
      if(url.pathname==="/cdn-page")html=html.replace('/app.js','https://assets.example/app.js');
      send("text/html",html);return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const port=(server.address() as {port:number}).port;
  const transport=((url:URL,options:RequestOptions,callback:(response:IncomingMessage)=>void)=>{
    calls.push(url.href);
    assert.equal(options.agent,false);
    assert.equal(options.headers&&"cookie" in options.headers,false);
    // A local fixture is substituted ONLY here, after inspecting the production
    // relay's pinned lookup. Production has no private-address exception.
    options.lookup!(url.hostname,{},(_error,address)=>{pins.push(String(address));assert.equal(address,"93.184.215.14");});
    return request(new URL(url.pathname+url.search,`http://127.0.0.1:${port}`),{...options,lookup:undefined},callback);
  }) as typeof request;
  const makeEgress=(resolve:Resolver=async()=>[{address:"93.184.215.14",family:4}],browser=true)=>new Egress(allowed,browser,resolve,transport,transport);
  return {calls,pins,makeEgress,close:()=>new Promise<void>(resolve=>{server.closeAllConnections();server.close(()=>resolve());})};
}
