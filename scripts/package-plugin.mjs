/* Prepare a portable submission folder once the public endpoint and policy URLs exist. */
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const [site,support,privacy,terms]=process.argv.slice(2);
function valid(url){
  let parsed;try{parsed=new URL(url);}catch{throw new Error('Provide valid public HTTPS URLs.');}
  if(parsed.protocol!=='https:'||parsed.hostname.endsWith('.example')||parsed.hostname==='localhost'||parsed.username||parsed.password)throw new Error('Provide actual public HTTPS URLs.');
  return parsed;
}
try{
  for(const u of [site,support,privacy,terms])valid(u);
  const base=valid(site);
  const output=resolve('submission/copyproof');
  await mkdir(output,{recursive:true});
  await cp('plugin/assets',output+'/assets',{recursive:true});
  await cp('plugin/skills',output+'/skills',{recursive:true});
  const manifest=JSON.parse(await readFile('plugin/plugin.json','utf8'));
  Object.assign(manifest.extensions['com.openai'].interface,{websiteURL:site,supportURL:support,privacyPolicyURL:privacy,termsOfServiceURL:terms});
  const mcp=JSON.parse(await readFile('plugin/mcp.json.example','utf8'));
  mcp.mcpServers.copyproof.url=new URL('/mcp',base).href;
  await writeFile(output+'/plugin.json',JSON.stringify(manifest,null,2)+'\n');
  await writeFile(output+'/mcp.json',JSON.stringify(mcp,null,2)+'\n');
  console.log('Package prepared in '+output+'. Review all metadata and verify the endpoint before zipping the contents.');
}catch(error){console.error(error.message);console.error('Usage: node scripts/package-plugin.mjs https://YOUR_HOST https://SUPPORT_PAGE https://PRIVACY_PAGE https://TERMS_PAGE');process.exitCode=1;}
