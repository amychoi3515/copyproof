import { build } from 'esbuild';
await build({entryPoints:['web/account.ts'],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:'public/account.js',minify:true,sourcemap:false,legalComments:'eof'});
