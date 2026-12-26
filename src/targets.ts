import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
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
