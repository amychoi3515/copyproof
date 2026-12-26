import { createHash, randomUUID } from "node:crypto";
import { load } from "cheerio";
import { auditInput, type AuditInput, type Check, type FetchPage, type Page, type Report, type Result } from "./schema.js";

export const normalize = (value:string) => value.normalize("NFC").replace(/[\s\u00a0\u202f]+/gu," ").trim();
const clamp = (value:string, max=500) => value.length > max ? value.slice(0,max)+"…" : value;
const webUrl = (value:string, base:string) => {
  try { const url = new URL(value, base); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
};
const baseResult = (check:Check, id:string) => ({
  id, label:check.label, url:check.url, kind:check.kind, expected:check.expected,
  observed:null, evidence:null, finalUrl:null, fetchedAt:null,source:null,
});
const errorResult = (check:Check, id:string, note:string):Result => ({...baseResult(check,id),status:"unable",note});

export function verify(check:Check, page:Page, id:string): Result {
  const base = {...baseResult(check,id), finalUrl:page.finalUrl, fetchedAt:page.fetchedAt,source:page.source??"html"};
  const source=page.source==="browser"?"browser-rendered DOM":"fetched HTML";
  const outcome = (status:Result["status"], note:string, observed:string|null=null, evidence:string|null=null):Result =>
    ({...base,status,note,observed:observed===null?null:clamp(observed,1200),evidence:evidence===null?null:clamp(evidence)});
  const $ = load(page.html);
  const mayBeDynamic = $("script[src],#root,#app,#__next").length>0;
  // Ignore known non-content and explicitly hidden DOM. CSS-driven visibility is not inferred.
  $("script,style,noscript,template,head script,svg,[hidden],[aria-hidden='true'],input[type='hidden']").remove();
  $("[style]").each((_,el)=>{ if(/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test($(el).attr("style")??"")) $(el).remove(); });
  const body = $("body");
  // Insert spaces at block boundaries without breaking inline words.
  const readable = (sel: ReturnType<typeof $>) => {
    const clone=sel.clone();
    clone.find("p,h1,h2,h3,h4,h5,h6,div,section,article,li,tr,td,br,header,footer,nav,main,aside,button").each((_,el)=> {
      $(el).prepend(" "); $(el).append(" ");
    });
    return normalize(clone.text());
  };
  if (check.kind==="language") {
    const actual = $("html").attr("lang")?.trim();
    if(!actual) return outcome("not_found","No HTML lang attribute was declared.");
    const matches=actual.toLowerCase()===check.expected.toLowerCase();
    return outcome(matches?"pass":"discrepancy",matches?"Declared page language matches the approved locale.":"Declared page language differs from the approved locale.",actual,`html lang="${actual}"`);
  }
  let region:ReturnType<typeof $>=body;
  if(check.selector) {
    try { region=$(check.selector).filter((_,el)=>$(el).is("body")||$(el).parents("body").length>0); }
    catch { return outcome("unable","Invalid or unsupported CSS selector."); }
    if(region.length!==1) return outcome("unable",region.length?"Selector matches multiple elements; narrow it to one element.":`Selector was not found in the ${source}.`);
  }
  if(check.kind==="link") {
    const documentBase=webUrl($("base").attr("href")??page.finalUrl,page.finalUrl)??page.finalUrl;
    const expected=webUrl(check.expected,page.finalUrl);
    if(!expected) return outcome("unable","Expected destination must be an HTTP(S) URL or relative path.");
    const anchors=region.find("a[href]").add(region.filter("a[href]")).toArray().map(el=>{
      const a=$(el); return {label:readable(a), target:webUrl(a.attr("href")??"",documentBase)};
    }).filter(a=>a.target);
    const relevant=check.linkLabel?anchors.filter(a=>a.label===normalize(check.linkLabel!)):anchors;
    const found=relevant.find(a=>a.target===expected);
    if(found) return outcome("pass","A matching anchor destination is present; destination availability was not tested.",found.target,found.label||"Anchor with no readable text");
    if(check.linkLabel&&relevant.length===1) return outcome("discrepancy","The approved link label is present, but its destination differs.",relevant[0].target,relevant[0].label);
    if(check.selector&&relevant.length===1) return outcome("discrepancy","The scoped anchor destination differs.",relevant[0].target,relevant[0].label);
    return outcome("not_found",`No matching anchor label and destination were found in the ${source}.`,null,relevant.length?`${relevant.length} candidate anchors; no exact match.`:null);
  }
  const actual=readable(region);
  if(!actual) return outcome("unable","No readable text was extracted from the selected region. Content may be client-rendered.");
  const expected=normalize(check.expected);
  if(check.kind==="exact_text") {
    return outcome(actual===expected?"pass":"discrepancy",actual===expected?"Scoped text matches exactly after Unicode and whitespace normalization.":"Scoped text differs from the approved text.",actual,actual);
  }
  // Treat checked values as literal, case-sensitive strings; avoid matching inside longer words/numbers.
  let index=actual.indexOf(expected);
  const tokenChar=(c:string|undefined)=>Boolean(c&&/[\p{L}\p{N}]/u.test(c));
  while(index!==-1 && ((tokenChar(expected[0])&&tokenChar(actual[index-1]))||(tokenChar(expected.at(-1))&&tokenChar(actual[index+expected.length])))) index=actual.indexOf(expected,index+1);
  if(index!==-1) {
    const start=Math.max(0,index-65), end=Math.min(actual.length,index+expected.length+65);
    return outcome("pass",`Approved literal text was found in the ${source}.`,expected,(start?"…":"")+actual.slice(start,end)+(end<actual.length?"…":""));
  }
  if(page.source!=="browser"&&!check.selector && actual.length<45 && mayBeDynamic) return outcome("unable","Very little readable HTML was available; the page may need JavaScript rendering.");
  return outcome("not_found",page.source==="browser"?"Approved literal text was not found in this browser DOM snapshot; later or interactive content was not tested.":"Approved literal text was not found in the fetched HTML. This is not proof it is absent from a JavaScript-rendered page.",check.selector?actual:null,check.selector?actual:null);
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
  const results=input.checks.map((check,i)=>{
    const id=createHash("sha256").update(JSON.stringify(check)+i).digest("hex").slice(0,10);
    const page=pages.get(new URL(check.url).href);
    if(!page || page instanceof Error) return errorResult(check,id,page?.message??"Page unavailable.");
    try{return verify(check,page,id);}catch{return errorResult(check,id,"The page could not be parsed safely.");}
  });
  const summary={total:results.length,pass:0,discrepancy:0,not_found:0,unable:0};
  for(const result of results) summary[result.status]++;
  return {id:randomUUID(),title:input.title,mode,rendering:input.rendering,createdAt:new Date().toISOString(),summary,results,input,
    limitations:[input.rendering==="browser"?"Checks inspect a bounded browser DOM snapshot at 1280 × 900 after network idle and a short settle period; later updates, interaction, shadow DOM, frames and workers are unsupported.":"Checks inspect server-returned HTML, not browser-rendered JavaScript or computed CSS.",
    "Text comparison is case-sensitive, with Unicode NFC and whitespace normalization.",
    "Link checks verify href values, not destination health or interaction behavior.",
    "A not-found or unable result requires human review; this is not a certification."]};
}
