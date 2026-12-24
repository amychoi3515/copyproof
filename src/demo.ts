import { readFile } from "node:fs/promises";
import { audit } from "./audit.js";
import type { AuditInput } from "./schema.js";
const en="https://northline.example/en/workshop",fr="https://northline.example/fr/atelier";
export const demoInput:AuditInput={
  title:"Northline · April workshop",checks:[
    {kind:"exact_text",url:en,label:"Workshop title",selector:"#title",expected:"Design systems intensive"},
    {kind:"exact_text",url:en,label:"Approved date · EN",selector:"#date",expected:"April 6, 2027"},
    {kind:"text",url:en,label:"Workshop fee",expected:"CA$450"},
    {kind:"link",url:en,label:"Registration destination",linkLabel:"Register now",expected:"/register/current"},
    {kind:"language",url:fr,label:"French locale",expected:"fr-CA"},
    {kind:"exact_text",url:fr,label:"Approved date · FR",selector:"#date",expected:"6 avril 2027"},
    {kind:"exact_text",url:fr,label:"Localized registration CTA",selector:"#cta",expected:"S’inscrire"},
    {kind:"text",url:fr,label:"French workshop fee",expected:"450 $ CA"},
    {kind:"text",url:en,label:"Early-bird details",expected:"Early bird registration closes March 1."},
  ]
};
export function demoAudit(){
  return audit(demoInput,async url=>({url,finalUrl:url,html:await readFile(new URL(url===en?"../../fixtures/en.html":"../../fixtures/fr.html",import.meta.url),"utf8"),fetchedAt:new Date().toISOString()}),"demo");
}
