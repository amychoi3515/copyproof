import { chromium, type Browser } from "playwright";
import { Egress, limits } from "./egress.js";
import { browserLauncher, verifyIsolation } from "./isolation.js";
import { validateTarget } from "./targets.js";
import type { Page } from "./schema.js";

export function createBrowserFetcher(allowed:readonly string[],makeEgress=()=>new Egress(allowed,true)) {
  return async(raw:string):Promise<Page>=>{
    validateTarget(raw,allowed);
    const egress=makeEgress();
    let browser:Browser|undefined;
    let launcher:Awaited<ReturnType<typeof browserLauncher>>|undefined;
    let timer:NodeJS.Timeout|undefined;
    let failure:string|undefined;
    try {
      await verifyIsolation(Math.min(2000,egress.remaining()));
      launcher=await browserLauncher(chromium.executablePath());
      // Playwright controls Chromium over inherited pipes, never a listening port.
      browser=await chromium.launch({executablePath:launcher.path,headless:true,timeout:egress.remaining(),
        env:{PATH:process.env.PATH??"/usr/bin:/bin",HOME:process.env.HOME??"/tmp"},
        args:["--disable-quic","--disable-background-networking","--disable-extensions","--disable-sync"]});
      timer=setTimeout(()=>{egress.close();void browser?.close();},egress.remaining());
      const context=await browser.newContext({serviceWorkers:"block",acceptDownloads:false,viewport:{width:1280,height:900}});
      const page=await context.newPage();
      const fail=(reason:string)=>{failure??=reason;egress.close();void page.close().catch(()=>{});};
      page.on("pageerror",()=>fail("Page JavaScript failed during rendering."));
      page.on("crash",()=>fail("Browser page crashed."));
      page.on("requestfailed",()=>fail("A browser resource failed to load."));
      page.on("worker",()=>fail("Pages requiring workers are not supported."));
      page.on("frameattached",()=>fail("Pages requiring embedded frames are not supported."));
      context.on("page",popup=>{if(popup!==page){fail("Page opened an unsupported additional window.");void popup.close();}});
      await context.routeWebSocket("**/*",socket=>{fail("Pages requiring WebSockets are not supported.");socket.close();});
      // CDP pauses EVERY redirect hop, unlike Playwright route's redirect chain
      // shortcut. Only the Node relay can create upstream connections.
      const cdp=await context.newCDPSession(page);
      await cdp.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
      cdp.on("Fetch.requestPaused",event=>{
        void (async()=>{
          try {
            if(failure)throw Error(failure);
            if(event.request.method!=="GET")throw Error("Only public read-only GET browser requests are supported.");
            const response=await egress.get(event.request.url);
            const redirect=[301,302,303,307,308].includes(response.status);
            if(!redirect&&(response.status<200||response.status>=300))throw Error(`Browser resource returned HTTP ${response.status}.`);
            const headers:{name:string;value:string}[]=[{name:"cache-control",value:"no-store"}];
            for(const key of ["content-type","content-security-policy","access-control-allow-origin","x-content-type-options","cross-origin-resource-policy"]){
              if(response.headers[key])headers.push({name:key,value:response.headers[key]});
            }
            if(redirect)headers.push({name:"location",value:validateTarget(new URL(response.headers.location,event.request.url).href,allowed).href});
            if(event.resourceType==="Document"&&!redirect&&!/^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(response.headers["content-type"]??""))throw Error("The page did not return HTML.");
            await cdp.send("Fetch.fulfillRequest",{requestId:event.requestId,responseCode:response.status,responseHeaders:headers,body:response.body.toString("base64")});
          } catch(error) {
            fail(error instanceof Error?error.message:"Browser request was blocked.");
            await cdp.send("Fetch.failRequest",{requestId:event.requestId,errorReason:"BlockedByClient"}).catch(()=>{});
          }
        })();
      });
      await page.goto(raw,{waitUntil:"networkidle",timeout:egress.remaining()});
      // A bounded snapshot, not an assertion that a site has finished all future work.
      await page.waitForTimeout(Math.min(300,egress.remaining()));
      if(failure)throw Error(failure);
      const finalUrl=validateTarget(page.url(),allowed).href;
      const html=await page.evaluate(()=>{
        if(document.getElementsByTagName("*").length>20_000)throw Error("Rendered DOM exceeds the element limit.");
        const clone=document.documentElement.cloneNode(true) as HTMLElement;
        const originals=[document.documentElement,...document.documentElement.querySelectorAll("*")];
        const copies=[clone,...clone.querySelectorAll("*")];
        originals.forEach((node,i)=>{
          const style=getComputedStyle(node);
          if(style.display==="none"||style.visibility==="hidden"||style.visibility==="collapse")copies[i].setAttribute("hidden","");
        });
        const snapshot="<!doctype html>"+clone.outerHTML;
        if(snapshot.length>1_000_000)throw Error("Rendered HTML exceeds the extraction limit.");
        return snapshot;
      });
      if(failure||Date.now()>=egress.deadline)throw Error(failure??"Browser rendering timed out.");
      if(Buffer.byteLength(html)>limits.responseBytes)throw Error("Rendered HTML exceeds the 1 MB extraction limit.");
      return {url:raw,finalUrl,html,fetchedAt:new Date().toISOString(),source:"browser"};
    } catch(error) {
      throw Error("Unable to verify browser-rendered page: "+(failure??(error instanceof Error?error.message.split("\n")[0]:"Rendering failed.")));
    } finally {
      if(timer)clearTimeout(timer);
      egress.close();
      await browser?.close().catch(()=>{});
      await launcher?.cleanup();
    }
  };
}
