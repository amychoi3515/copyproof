import { createHash, randomUUID } from "node:crypto";
import { auditInput, type AuditInput, type Check, type FetchPage, type Page, type Report, type Result } from "./schema.js";
import { verifyPage } from "./parser.js";
export {normalize} from "./text.js";
const baseResult = (check:Check, id:string) => ({
  id, label:check.label, url:check.url, kind:check.kind, expected:check.expected,
  observed:null, evidence:null, finalUrl:null, fetchedAt:null,source:null,
});
const errorResult = (check:Check, id:string, note:string):Result => ({...baseResult(check,id),status:"unable",note});


export async function verify(check:Check,page:Page,id:string):Promise<Result>{
  return (await verifyPage(page,[{check,id}]))[0];
}

export async function audit(raw:AuditInput, fetchPage:FetchPage, mode:Report["mode"]="live"):Promise<Report> {
  const input=auditInput.parse(raw);
  const urls=[...new Set(input.checks.map(c=>new URL(c.url).href))];
  if(urls.length>5) throw new Error("An audit supports at most five unique page URLs.");
  // Fetch each page once, sequentially to bound resource use; cache only for this audit.
  const pages=new Map<string,Page|Error>();
  for(const url of urls) {
    try { pages.set(url,await fetchPage(url)); }
    catch(error) { pages.set(url,error instanceof Error?error:new Error("Page unavailable.")); }
  }
  const identified=input.checks.map((check,i)=>({check,id:createHash("sha256").update(JSON.stringify(check)+i).digest("hex").slice(0,10)}));
  const byId=new Map<string,Result>();
  for(const url of urls){
    const group=identified.filter(({check})=>new URL(check.url).href===url);
    const page=pages.get(url);
    const outcomes=!page||page instanceof Error?group.map(({check,id})=>errorResult(check,id,page?.message??"Page unavailable.")):await verifyPage(page,group);
    for(const outcome of outcomes)byId.set(outcome.id,outcome);
  }
  const results=identified.map(({id})=>byId.get(id)!);
  const summary={total:results.length,pass:0,discrepancy:0,not_found:0,unable:0};
  for(const result of results) summary[result.status]++;
  return {id:randomUUID(),title:input.title,mode,rendering:input.rendering,createdAt:new Date().toISOString(),summary,results,input,
    limitations:[input.rendering==="browser"?"Checks inspect a bounded browser DOM snapshot at 1280 × 900 after network idle and a short settle period; later updates, interaction, shadow DOM, frames and workers are unsupported.":"Checks inspect server-returned HTML, not browser-rendered JavaScript or computed CSS.",
    "Text comparison is case-sensitive, with Unicode NFC and whitespace normalization.",
    "Link checks verify href values, not destination health or interaction behavior.",
    "A not-found or unable result requires human review; this is not a certification."]};
}
