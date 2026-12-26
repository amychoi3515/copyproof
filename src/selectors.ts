import {parse,SelectorType,type Selector} from "css-what";
import {jQueryFactory} from "jquery/factory-slim";

// Preserve the former engine's supported pseudo-classes. New DOM-only state
// selectors must not silently acquire different meaning during migration.
const supported=new Set(("contains icontains nth-child nth-last-child nth-of-type nth-last-of-type root scope hover visited active "+
  "empty first-child last-child first-of-type last-of-type only-of-type only-child any-link link disabled enabled checked required optional selected "+
  "checkbox file password radio reset image submit parent header button input text not is matches where has first last eq nth gt lt even odd").split(" "));

export function createSelector(window:unknown,document:Document):(raw:string)=>Element[]{
  const $=jQueryFactory(window);
  $.expr.pseudos.icontains=$.expr.createPseudo(argument=>{
    const expected=argument.replace(/\\([0-9a-f]{1,6})(?:\r\n|[ \t\r\n\f])?|\\([^\r\n\f])/gi,(_match,hex:string|undefined,other:string)=>{
      if(!hex)return other;
      const point=Number.parseInt(hex,16);
      return point>0&&point<=0x10ffff?String.fromCodePoint(point):"\uFFFD";
    }).toLowerCase();
    return element=>(element.textContent??"").toLowerCase().includes(expected);
  });
  $.expr.pseudos.matches=$.expr.createPseudo(argument=>element=>$.find.matchesSelector(element,argument));
  return raw=>{
    const ast=parse(raw);
    const pending:Selector[]=ast.flat();
    while(pending.length){
      const token=pending.pop()!;
      if(token.type===SelectorType.PseudoElement||token.type===SelectorType.ColumnCombinator||("namespace" in token&&token.namespace!=null))
        throw Error("Unsupported selector.");
      if(token.type!==SelectorType.Pseudo)continue;
      if(!supported.has(token.name))throw Error("Unsupported selector.");
      if(/^nth-(?:last-)?(?:child|of-type)$/.test(token.name)&&
        (typeof token.data!=="string"||! /^(?:even|odd|[+-]?\d+|[+-]?\d*n(?:\s*[+-]\s*\d+)?)$/i.test(token.data.trim())))
        throw Error("Unsupported selector.");
      if(Array.isArray(token.data))for(const group of token.data)pending.push(...group);
    }
    // Native selection finds every duplicate ID. jQuery's ID fast path may
    // return just one; use it only for legacy extensions native CSS rejects.
    try{return [...document.querySelectorAll(raw)];}
    catch{return $.find(raw,document);}
  };
}
