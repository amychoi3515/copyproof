import {z} from "zod";
import {checkSchema,resultSchema,type Check,type Page,type Result} from "./schema.js";
import {parserLimits} from "./parser-limits.js";
import {runBoundedWorker} from "./worker-runner.js";

type Item={check:Check;id:string};
const response=z.object({results:z.array(resultSchema).max(parserLimits.checks).optional(),error:z.string().max(200).optional()});
export async function verifyPage(page:Page,checks:Item[]):Promise<Result[]>{
  try{
    if(Buffer.byteLength(page.html)>parserLimits.htmlBytes)throw Error("HTML exceeds the parser byte limit.");
    if(checks.length>parserLimits.checks)throw Error("HTML exceeds the parser check limit.");
    checks.forEach(({check})=>checkSchema.parse(check));
    const output=response.parse(await runBoundedWorker(new URL("./parser-worker.js",import.meta.url),{page,checks}));
    if(output.error)throw Error(output.error);
    if(!output.results||output.results.length!==checks.length||output.results.some((r,i)=>r.id!==checks[i].id))throw Error("HTML parser returned an incomplete result.");
    return output.results;
  }catch(error){
    const note=error instanceof Error&&! (error instanceof z.ZodError)?error.message:"Invalid check input for the HTML parser.";
    return checks.map(({check,id})=>({id,label:check.label,url:check.url,kind:check.kind,expected:check.expected,status:"unable",note,
      observed:null,evidence:null,finalUrl:null,fetchedAt:null,source:null}));
  }
}
