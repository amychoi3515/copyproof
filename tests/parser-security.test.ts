import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {load} from "cheerio";
import {verify} from "../src/audit.js";

const url="https://fixture.example/";
const page={url,finalUrl:url,fetchedAt:"2026-12-25T00:00:00Z",html:`
  <html lang="fr-CA"><body><main id="copy"><section data-copy="Café &amp; thé">
    <p class="approved">Café &amp; thé</p><p class="other">Other copy</p>
    <a href="/register?locale=fr&amp;step=1">Register</a>
  </section></main></body></html>`};

test("patched selector parser preserves compound, escaped, relational and positional selectors",()=>{
  for(const selector of [
    '#copy > section > p.approved',
    'section[data-copy="Café & thé"] p:first-child',
    'p:not(.other):is(.approved)',
    'section:has(a[href]) p.approved',
    'p:nth-child(1)',
    'p:eq(0)',
    '.\\61 pproved',
  ]){
    const result=verify({url,label:selector,kind:"exact_text",selector,expected:"Café & thé"},page,"test");
    assert.equal(result.status,"pass",selector);
  }
  const link=verify({url,label:"Escaped href",kind:"link",selector:'a[href*="locale=fr"]',expected:"/register?locale=fr&step=1"},page,"link");
  assert.equal(link.status,"pass");
});

test("patched HTML parser preserves malformed markup repair, fragments and Unicode entities",()=>{
  const $=load('<table><tr><td>Café &amp; thé</table><select><option>One<option>Two</select>');
  assert.equal($("table > tbody > tr > td").text(),"Café & thé");
  assert.equal($("select > option").length,2);
  // clone/prepend/append exercise Cheerio's parseFragment and serialize paths.
  const clone=$("td").clone().prepend("Approved: ").append(" · verified");
  assert.equal(clone.text(),"Approved: Café & thé · verified");
  assert.match($.html(clone),/Café &amp; thé/);
});

test("patched parsers handle surrogate-pair and deeply nested selector regressions in a bounded child",()=>{
  // Exercise the actual parser resolved by Cheerio, including its CommonJS
  // selector consumer. Timeout bounds any regression instead of hanging CI.
  const child=spawnSync(process.execPath,["--input-type=module","-e",`
    import assert from 'node:assert/strict';
    import {load} from 'cheerio';
    import {createRequire} from 'node:module';
    import {ParserStream} from 'parse5-parser-stream';
    import {adapter} from 'parse5-htmlparser2-tree-adapter';
    const require=createRequire(import.meta.resolve('cheerio-select'));
    const {parse,stringify}=require('css-what');
    const selector=':not('.repeat(10000)+'a'+')'.repeat(10000);
    assert.equal(stringify(parse(selector)),selector);
    const escaped='.scope'+String.fromCharCode(92)+'{'+String.fromCharCode(92)+'} body';
    assert.equal(stringify(parse(escaped)),escaped);
    assert.throws(()=>parse('.scope }body{color:red}x'));
    for(const value of ['\\udc00\\udc00OK','\\ud800\\ud800OK','\\udc00OK','\\ud83d\\ude00OK']){
      assert.ok(load('<p>'+value+'</p>')('p').text().endsWith('OK'));
    }
    const stream=new ParserStream({treeAdapter:adapter});
    await new Promise((resolve,reject)=>{
      stream.on('error',reject);
      stream.end('<p>\\udc00\\udc00OK</p>',resolve);
    });
    assert.ok(load(stream.document)('p').text().endsWith('OK'));
  `],{timeout:3000,encoding:"utf8",maxBuffer:10000});
  assert.equal(child.error,undefined,child.error?.message);
  assert.equal(child.status,0,child.stderr);
});
