import { createApp } from "./app.js";
import { authConfig } from "./auth.js";
const allowed=(process.env.COPYPROOF_ALLOWED_HOSTS??"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean);
const origins=(process.env.COPYPROOF_ALLOWED_ORIGINS??"").split(",").map(s=>s.trim()).filter(Boolean);
const app=createApp({config:authConfig(),liveEnabled:process.env.COPYPROOF_LIVE_ENABLED==="true",allowed,origins});
const port=Number(process.env.PORT??8787),host=process.env.HOST??"127.0.0.1";
app.listen(port,host,()=>console.log(`Copyproof: http://${host}:${port} · MCP: /mcp`));
