// Trusted test-only worker fixture; never selectable by MCP or HTML input.
import {workerData} from 'node:worker_threads';
if(workerData==='hang'){for(;;){}}
if(workerData==='memory'){const retained:number[][]=[];for(;;)retained.push(new Array(100_000).fill(1));}
throw Error('Synthetic parser worker crash');
