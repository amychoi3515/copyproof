import { request as httpsRequest } from "node:https";
import { request as httpRequest } from "node:http";
import { lookup } from "node:dns/promises";
import { publicAddress, validateTarget } from "./targets.js";

export const limits = {pageMs:8_000,responseBytes:1_000_000,redirects:3,browserRequests:40,browserBytes:5_000_000,concurrentRequests:6} as const;
export type EgressOptions = {guard?:(url:URL)=>Promise<void>;responseBytes?:number;accept?:"text/plain";rejectRedirects?:boolean};
export type WireResponse = {status:number;headers:Record<string,string>;body:Buffer};
export type Resolver = (hostname:string)=>Promise<{address:string;family:number}[]>;

// One budget covers the document, subresources, redirects, DNS and outstanding sockets.
export class Egress {
  readonly deadline=Date.now()+limits.pageMs;
  private requests=0;
  private bytes=0;
  private redirects=0;
  private active=0;
  private controller=new AbortController();
  private timer:ReturnType<typeof setTimeout>;
  constructor(readonly allowed:readonly string[],private browser=false,private resolve:Resolver=hostname=>lookup(hostname,{all:true}),private requestHTTP:typeof httpRequest=httpRequest,private requestHTTPS:typeof httpsRequest=httpsRequest,private options:EgressOptions={}) {
    if(options.responseBytes!==undefined&&(!Number.isSafeInteger(options.responseBytes)||options.responseBytes<1||options.responseBytes>limits.responseBytes))throw Error("Invalid response byte limit.");
    this.timer=setTimeout(()=>this.close(),limits.pageMs);
  }
  private async authorize(url:URL){
    if(this.options.guard){
      let timer:ReturnType<typeof setTimeout>|undefined;
      try{await Promise.race([this.options.guard(url),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("Page authorization timed out.")),this.remaining());})]);}finally{clearTimeout(timer);}
    }
    if(this.controller.signal.aborted||Date.now()>=this.deadline)throw Error("Page request timed out.");
  }
  remaining(){return Math.max(1,this.deadline-Date.now());}
  close(){clearTimeout(this.timer);this.controller.abort();}
  async get(raw:string):Promise<WireResponse> {
    const url=validateTarget(raw,this.allowed);
    if(this.controller.signal.aborted||Date.now()>=this.deadline)throw Error("Page request timed out.");
    if(++this.requests>(this.browser?limits.browserRequests:limits.redirects+1))throw Error("Page exceeded the request limit.");
    if(++this.active>limits.concurrentRequests){this.active--;throw Error("Page exceeded the concurrent request limit.");}
    try {
      await this.authorize(url);
      const addresses=await new Promise<Awaited<ReturnType<Resolver>>>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error("DNS resolution timed out.")),this.remaining());
        this.resolve(url.hostname).then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
      });
      if(!addresses.length||addresses.some(x=>!publicAddress(x.address)))throw Error("Page hostname resolves to a restricted network address.");
      if(this.controller.signal.aborted)throw Error("Page request timed out.");
      await this.authorize(url);
      const pinned=addresses.find(x=>x.family===4)??addresses[0];
      const result=await new Promise<WireResponse>((resolve,reject)=>{
        const request=(url.protocol==="https:"?this.requestHTTPS:this.requestHTTP)(url,{
          method:"GET",agent:false,family:pinned.family,signal:this.controller.signal,
          // Socket uses the checked address; TLS validates the original hostname.
          lookup:(_hostname,_options,cb)=>cb(null,pinned.address,pinned.family),
          headers:{"User-Agent":"Copyproof/0.2.0 (authorized content verification)","Accept":this.options.accept??(this.browser?"*/*":"text/html,application/xhtml+xml"),"Accept-Encoding":"identity"},
        },response=>{
          const status=response.statusCode??0;
          const headers:Record<string,string>={};
          for(const [key,value] of Object.entries(response.headers))if(typeof value==="string")headers[key]=value;
          if([301,302,303,307,308].includes(status)){
            response.destroy();
            if(this.options.rejectRedirects){reject(Error("Proof redirects are not permitted."));return;}
            if(!headers.location){reject(Error("Redirect did not specify a destination."));return;}
            try{validateTarget(new URL(headers.location,url).href,this.allowed);}catch(error){reject(error);return;}
            if(++this.redirects>limits.redirects){reject(Error("Page exceeded the redirect limit."));return;}
            resolve({status,headers,body:Buffer.alloc(0)});return;
          }
          if(headers["content-encoding"]&&headers["content-encoding"]!=="identity"){
            response.destroy();reject(Error("Unsupported HTTP content encoding."));return;
          }
          const chunks:Buffer[]=[];let bytes=0;
          response.on("data",(chunk:Buffer)=>{
            bytes+=chunk.length;this.bytes+=chunk.length;
            if(bytes>(this.options.responseBytes??limits.responseBytes)||this.bytes>(this.browser?limits.browserBytes:limits.responseBytes)){
              const error=Error("Page exceeded the response byte limit.");reject(error);request.destroy(error);return;
            }
            chunks.push(Buffer.from(chunk));
          });
          response.on("end",()=>resolve({status,headers,body:Buffer.concat(chunks)}));
          response.on("error",reject);
          response.on("aborted",()=>reject(Error("Page download was interrupted.")));
        });
        request.on("error",()=>reject(Error("Could not fetch page within network and time limits.")));
        request.end();
      });
      await this.authorize(url);
      return result;
    } finally {this.active--;}
  }
  async document(raw:string){
    let url=validateTarget(raw,this.allowed);
    for(;;){
      const response=await this.get(url.href);
      if(response.headers.location&&[301,302,303,307,308].includes(response.status)){
        url=validateTarget(new URL(response.headers.location,url).href,this.allowed);continue;
      }
      if(response.status<200||response.status>=300)throw Error(`Page returned HTTP ${response.status}; no content was verified.`);
      if(!/^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(response.headers["content-type"]??""))throw Error("The page did not return HTML.");
      return {url,response};
    }
  }
}
