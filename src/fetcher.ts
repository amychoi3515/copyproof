import { Egress } from "./egress.js";
import type { Page } from "./schema.js";
export { publicAddress, validateTarget } from "./targets.js";

export function createFetcher(allowed:readonly string[],makeEgress=()=>new Egress(allowed)) {
  return async (raw:string):Promise<Page>=>{
    const egress=makeEgress();
    try {
      const {url,response}=await egress.document(raw);
      const charset=response.headers["content-type"].match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]??"utf-8";
      let html:string;
      try{html=new TextDecoder(charset,{fatal:true}).decode(response.body);}catch{throw Error("Unsupported or invalid page text encoding.");}
      return {url:raw,finalUrl:url.href,html,fetchedAt:new Date().toISOString(),source:"html"};
    } finally {egress.close();}
  };
}
