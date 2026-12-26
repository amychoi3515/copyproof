import {Worker} from "node:worker_threads";
import {parserLimits} from "./parser-limits.js";

let active=0;
// URL is supplied only by trusted application code; no API input or environment
// variable can select the executable or raise these limits.
export async function runBoundedWorker(url:URL,data:unknown,timeoutMs:number=parserLimits.timeoutMs):Promise<unknown>{
  if(/--(?:max[-_]old[-_]space[-_]size(?:[-_]percentage)?|max[-_]semi[-_]space[-_]size)(?:=|\s|$)/.test(process.execArgv.join(" ")+" "+(process.env.NODE_OPTIONS??"")))
    throw Error("Parser cannot run with host heap-limit overrides.");
  if(active>=parserLimits.workers)throw Error("Parser capacity is busy. Retry shortly.");
  active++;
  let worker:Worker|undefined,timer:NodeJS.Timeout|undefined;
  try{
    return await new Promise((resolve,reject)=>{
      worker=new Worker(url,{workerData:data,env:{},execArgv:[],stdout:true,stderr:true,
        resourceLimits:{maxOldGenerationSizeMb:parserLimits.oldHeapMb,maxYoungGenerationSizeMb:parserLimits.youngHeapMb,stackSizeMb:parserLimits.stackMb}});
      // Discard output rather than forwarding untrusted markup to service logs.
      worker.stdout?.resume();worker.stderr?.resume();
      timer=setTimeout(()=>reject(Error("HTML parser exceeded its time limit.")),Math.max(1,Math.min(timeoutMs,parserLimits.timeoutMs)));
      worker.once("message",resolve);
      worker.once("error",()=>reject(Error("HTML parser failed within its memory or execution limits.")));
      worker.once("exit",()=>reject(Error("HTML parser exited without a complete result.")));
    });
  }finally{
    if(timer)clearTimeout(timer);
    await worker?.terminate().catch(()=>{});
    active--;
  }
}
