import { request as httpsRequest } from "node:https";
import { request as httpRequest } from "node:http";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import type { Page } from "./schema.js";

const MAX_BYTES=1_000_000;
const MAX_REDIRECTS=3;
const TOTAL_MS=8_000;

export function validateTarget(raw:string,allowed:readonly string[]):URL {
  let url:URL;
  try{url=new URL(raw);}catch{throw new Error("Invalid page URL.");}
  if(!["https:","http:"].includes(url.protocol)||url.username||url.password||url.port)
    throw new Error("Only ordinary HTTP(S) URLs without credentials or nonstandard ports are supported.");
  const hostname=url.hostname.toLowerCase();
  if(hostname.endsWith(".")||isIP(hostname.replace(/^\[|\]$/g,""))||hostname==="localhost"||!hostname.includes("."))
    throw new Error("Local or literal IP destinations are not supported.");
  if(!allowed.includes(hostname))throw new Error("Page hostname is not on this server's authorized domain list.");
  url.hash="";
  return url;
}
export function publicAddress(address:string):boolean {
  try { const addr=ipaddr.parse(address); return addr.range()==="unicast" && !(addr.kind()==="ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()); }
  catch {return false;}
}
const withTimeout=<T>(promise:Promise<T>,ms:number):Promise<T>=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error("Page request timed out.")),Math.max(1,ms));
  promise.then(x=>{clearTimeout(timer);resolve(x);},e=>{clearTimeout(timer);reject(e);});
});
type Response={status:number;location?:string;html?:string};
async function pinnedRequest(url:URL,deadline:number):Promise<Response> {
  const addresses=await withTimeout(lookup(url.hostname,{all:true}),deadline-Date.now()).catch(()=>{throw new Error("Unable to resolve the authorized page hostname.");});
  if(!addresses.length||addresses.some(x=>!publicAddress(x.address))) throw new Error("Page hostname resolves to a restricted network address.");
  const pinned=addresses.find(x=>x.family===4)??addresses[0];
  if(Date.now()>=deadline) throw new Error("Page request timed out.");
  return new Promise((resolve,reject)=>{
    const requester=url.protocol==="https:"?httpsRequest:httpRequest;
    const req=requester(url,{
      method:"GET",agent:false,family:pinned.family,
      // Pin the connection to the exact address checked above; no second DNS lookup.
      lookup:(_hostname,_options,cb)=>cb(null,pinned.address,pinned.family),
      headers:{"User-Agent":"Copyproof/0.1 (authorized content verification)","Accept":"text/html,application/xhtml+xml","Accept-Encoding":"identity"},
    },res=>{
      const status=res.statusCode??0;
      if([301,302,303,307,308].includes(status)) {const location=res.headers.location;res.destroy();resolve({status,location});return;}
      if(status<200||status>=300){res.destroy();reject(new Error(`Page returned HTTP ${status}; no content was verified.`));return;}
      if(!/^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(res.headers["content-type"]??"")){
        res.destroy();reject(new Error("The page did not return HTML."));return;
      }
      if(res.headers["content-encoding"] && res.headers["content-encoding"]!=="identity"){
        res.destroy();reject(new Error("Unsupported HTTP content encoding."));return;
      }
      const chunks:Buffer[]=[];let bytes=0;
      res.on("data",chunk=>{
        bytes+=chunk.length;
        if(bytes>MAX_BYTES){req.destroy(new Error("HTML exceeds the 1 MB extraction limit."));return;}
        chunks.push(Buffer.from(chunk));
      });
      res.on("end",()=>{
        try{
          const charset=(res.headers["content-type"]??"").match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]??"utf-8";
          const html=new TextDecoder(charset,{fatal:true}).decode(Buffer.concat(chunks));
          resolve({status,html});
        }catch{reject(new Error("Unsupported or invalid page text encoding."));}
      });
      res.on("error",reject);
      res.on("aborted",()=>reject(new Error("Page download was interrupted.")));
    });
    const timer=setTimeout(()=>req.destroy(new Error("Page request timed out.")),deadline-Date.now());
    req.on("close",()=>clearTimeout(timer));
    req.on("error",error=>reject(new Error(error.message.startsWith("HTML exceeds")?error.message:"Could not fetch page within network and time limits.")));
    req.end();
  });
}
export function createFetcher(allowed:readonly string[]) {
  return async (raw:string):Promise<Page>=>{
    let url=validateTarget(raw,allowed);
    const deadline=Date.now()+TOTAL_MS;
    for(let i=0;i<=MAX_REDIRECTS;i++){
      const response=await pinnedRequest(url,deadline);
      if(response.location){url=validateTarget(new URL(response.location,url).href,allowed);continue;}
      if(response.html===undefined)throw new Error("No HTML was obtained from the page.");
      return {url:raw,finalUrl:url.href,html:response.html,fetchedAt:new Date().toISOString()};
    }
    throw new Error("Page exceeded the redirect limit.");
  };
}
