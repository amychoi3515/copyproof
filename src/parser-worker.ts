import {parentPort,workerData} from "node:worker_threads";
import {parseAndVerify,type IdentifiedCheck} from "./verification.js";
import type {Page} from "./schema.js";

const {page,checks}=workerData as {page:Page;checks:IdentifiedCheck[]};
try{parentPort!.postMessage({results:parseAndVerify(page,checks)});}
catch(error){
  const message=error instanceof Error&&/^HTML exceeds the parser /.test(error.message)?error.message:"The page could not be parsed safely within parser limits.";
  parentPort!.postMessage({error:message});
}
