import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm, readlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const quote=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'";
// No configurable unsafe launcher or fallback: unsupported kernels must fail closed.
export function isolationCommand(executable:string,args:string[]=[]):{file:string;args:string[]} {
  if(process.platform==="darwin")return {file:"/usr/bin/sandbox-exec",args:["-p",'(version 1)(allow default)(deny network-outbound (remote ip "*:*"))(deny network-inbound (local ip "*:*"))(deny network-bind (local ip "*:*"))',executable,...args]};
  if(process.platform!=="linux")throw Error("Browser network isolation is unavailable on this OS.");
  return {file:"/usr/bin/bwrap",args:[
    "--unshare-user","--disable-userns","--unshare-net","--unshare-pid","--unshare-ipc","--unshare-uts",
    "--die-with-parent","--new-session","--cap-drop","ALL",
    "--ro-bind","/usr","/usr","--ro-bind-try","/lib","/lib","--ro-bind-try","/lib64","/lib64",
    "--ro-bind-try","/bin","/bin","--ro-bind-try","/etc/fonts","/etc/fonts",
    "--ro-bind",dirname(executable),dirname(executable),
    "--proc","/proc","--dev","/dev","--tmpfs","/tmp","--tmpfs","/home",
    "--clearenv","--setenv","HOME","/tmp","--setenv","PATH","/usr/bin:/bin",
    "--setenv","LANG","C.UTF-8","--chdir","/tmp","--",executable,...args,
  ]};
}

export async function isolatedOutput(executable:string,args:string[],timeout=2000):Promise<string> {
  const command=isolationCommand(executable,args);
  return new Promise((resolve,reject)=>{
    const child=spawn(command.file,command.args,{stdio:["ignore","pipe","ignore"],env:{PATH:process.env.PATH}});
    let output="";
    const timer=setTimeout(()=>{child.kill("SIGKILL");reject(Error("Isolation probe timed out."));},timeout);
    child.stdout.on("data",chunk=>{output+=chunk;if(output.length>4096)child.kill("SIGKILL");});
    child.on("error",()=>{clearTimeout(timer);reject(Error("OS browser network isolation is unavailable."));});
    child.on("exit",code=>{clearTimeout(timer);code===0?resolve(output):reject(Error("OS browser network isolation is unavailable."));});
  });
}

// Independent of Playwright routing: macOS must deny IP connections; Linux must
// enter a distinct network namespace with no external devices or IPv4 routes.
export async function verifyIsolation(timeout=2000){
  const parentNetwork=process.platform==="linux"?await readlink("/proc/self/ns/net"):null;
  const probe=process.platform==="linux"?`
    const fs=require('node:fs');
    if(fs.readlinkSync('/proc/self/ns/net')===${JSON.stringify(parentNetwork)})process.exit(1);
    const devices=fs.readFileSync('/proc/net/dev','utf8').trim().split('\\n').slice(2);
    if(devices.some(line=>line.split(':')[0].trim()!=='lo'))process.exit(1);
    const routes=fs.readFileSync('/proc/net/route','utf8').trim().split('\\n').slice(1);
    if(routes.length)process.exit(1);
    console.log('isolated');
  `:`
    const net=require('node:net');
    const s=net.connect({host:'127.0.0.1',port:9});
    s.on('connect',()=>process.exit(1));
    s.on('error',e=>{if(e.code!=='EPERM'&&e.code!=='EACCES')process.exit(1);console.log('isolated');});
  `;
  if((await isolatedOutput(process.execPath,["-e",probe],timeout)).trim()!=="isolated")throw Error("Browser network isolation could not be verified.");
}

export async function browserLauncher(executable:string){
  const dir=await mkdtemp(join(tmpdir(),"copyproof-launch-"));
  const path=join(dir,"chromium");
  const command=isolationCommand(executable);
  await writeFile(path,"#!/bin/sh\nexec "+[command.file,...command.args].map(quote).join(" ")+' "$@"\n',{mode:0o700});
  return {path,cleanup:()=>rm(dir,{recursive:true,force:true})};
}
