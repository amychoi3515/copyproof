import { JSDOM, VirtualConsole } from "jsdom";
import { jQueryFactory } from "jquery/factory-slim";
import { normalize } from "./text.js";
import { parserLimits } from "./parser-limits.js";
import type { Check,Page,Result } from "./schema.js";

export type IdentifiedCheck={check:Check;id:string};
const clamp = (value:string, max=500) => value.length > max ? value.slice(0,max)+"…" : value;
const webUrl = (value:string, base:string) => {
  try { const url = new URL(value, base); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
};
const baseResult = (check:Check, id:string) => ({
  id, label:check.label, url:check.url, kind:check.kind, expected:check.expected,
  observed:null, evidence:null, finalUrl:null, fetchedAt:null,source:null,
});
const errorResult = (check:Check, id:string, note:string):Result => ({...baseResult(check,id),status:"unable",note});

function compare(check:Check, page:Page, id:string, document:Document, select:(selector:string)=>Element[], mayBeDynamic:boolean): Result {
  const base = {...baseResult(check,id), finalUrl:page.finalUrl, fetchedAt:page.fetchedAt,source:page.source??"html"};
  const source=page.source==="browser"?"browser-rendered DOM":"fetched HTML";
  const outcome = (status:Result["status"], note:string, observed:string|null=null, evidence:string|null=null):Result =>
    ({...base,status,note,observed:observed===null?null:clamp(observed,1200),evidence:evidence===null?null:clamp(evidence)});
  const body=document.body;
  // Iterative traversal preserves the old block spacing without clone recursion.
  const readable=(root:Element)=>{
    if(!root)return "";
    const chunks:string[]=[];
    const stack:{node:Node;end?:boolean}[]=[{node:root}];
    while(stack.length){
      const {node,end}=stack.pop()!;
      if(end){chunks.push(" ");continue;}
      if(node.nodeType===3){chunks.push(node.nodeValue??"");continue;}
      if(node.nodeType!==1)continue;
      const block=node!==root&&/^(P|H[1-6]|DIV|SECTION|ARTICLE|LI|TR|TD|BR|HEADER|FOOTER|NAV|MAIN|ASIDE|BUTTON)$/.test((node as Element).tagName);
      if(block){chunks.push(" ");stack.push({node,end:true});}
      for(let i=node.childNodes.length-1;i>=0;i--)stack.push({node:node.childNodes[i]});
    }
    return normalize(chunks.join(""));
  };
  if (check.kind==="language") {
    const actual = document.documentElement?.getAttribute("lang")?.trim();
    if(!actual) return outcome("not_found","No HTML lang attribute was declared.");
    const matches=actual.toLowerCase()===check.expected.toLowerCase();
    return outcome(matches?"pass":"discrepancy",matches?"Declared page language matches the approved locale.":"Declared page language differs from the approved locale.",actual,`html lang="${actual}"`);
  }
  let region:Element=body;
  if(check.selector) {
    let matches:Element[];
    try { matches=select(check.selector).filter(el=>el===body||Boolean(body?.contains(el))); }
    catch { return outcome("unable","Invalid or unsupported CSS selector."); }
    if(matches.length!==1) return outcome("unable",matches.length?"Selector matches multiple elements; narrow it to one element.":`Selector was not found in the ${source}.`);
    region=matches[0];
  }
  if(check.kind==="link") {
    const documentBase=webUrl(document.querySelector("base")?.getAttribute("href")??page.finalUrl,page.finalUrl)??page.finalUrl;
    const expected=webUrl(check.expected,page.finalUrl);
    if(!expected) return outcome("unable","Expected destination must be an HTTP(S) URL or relative path.");
    const anchors=[...(region?.matches("a[href]")?[region]:[]),...(region?.querySelectorAll("a[href]")??[])].map(el=>({
      label:readable(el),target:webUrl(el.getAttribute("href")??"",documentBase)
    })).filter(a=>a.target);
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


// Only imported by the fixed parser worker; never called on the server event loop.
export function parseAndVerify(page:Page,checks:IdentifiedCheck[]):Result[]{
  if(Buffer.byteLength(page.html)>parserLimits.htmlBytes)throw Error("HTML exceeds the parser byte limit.");
  const dom=new JSDOM(page.html,{
    url:page.finalUrl,contentType:"text/html",
    // These undefined values are jsdom's explicit inert settings. Never enable
    // outside-only/dangerously or resources: usable for fetched page content.
    runScripts:undefined,resources:undefined,pretendToBeVisual:false,
    virtualConsole:new VirtualConsole(),storageQuota:0,
    beforeParse(window){
      const blocked=()=>{throw Error("Parser network APIs are disabled.");};
      Object.defineProperties(window,{
        fetch:{value:blocked},XMLHttpRequest:{value:blocked},WebSocket:{value:blocked},
      });
    },
  });
  try{
    const document=dom.window.document;
    const stack:{node:Node;depth:number}[]=[{node:document,depth:0}];let count=0;
    while(stack.length){
      const {node,depth}=stack.pop()!;
      if(++count>parserLimits.nodes||depth>parserLimits.depth)throw Error("HTML exceeds the parser DOM size or depth limit.");
      for(let i=node.childNodes.length-1;i>=0;i--)stack.push({node:node.childNodes[i],depth:depth+1});
      if(node.nodeType===1&&(node as Element).tagName==="TEMPLATE")stack.push({node:(node as HTMLTemplateElement).content,depth:depth+1});
    }
    const mayBeDynamic=Boolean(document.querySelector("script[src],#root,#app,#__next"));
    for(const el of document.querySelectorAll("script,style,noscript,template,svg,[hidden],[aria-hidden='true'],input[type='hidden']"))el.remove();
    for(const el of document.querySelectorAll("[style]"))if(/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(el.getAttribute("style")??""))el.remove();
    // Only the selector API is used; never interpret selectors as HTML or call
    // jQuery's DOM insertion/evaluation APIs. Slim omits AJAX functionality.
    const $=jQueryFactory(dom.window);
    const select=(selector:string)=>{
      // Native selection returns every duplicate ID; jQuery's ID fast path can
      // return only one. Keep uniqueness checks exhaustive for standard CSS.
      try{return [...document.querySelectorAll(selector)];}
      catch{return $.find(selector,document);}
    };
    return checks.map(({check,id})=>compare(check,page,id,document,select,mayBeDynamic));
  }finally{dom.window.close();}
}
