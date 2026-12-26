declare module "jquery/factory-slim" {
  export function jQueryFactory(window:unknown):{
    find:{(selector:string,context:Document):Element[];matchesSelector(element:Element,selector:string):boolean};
    expr:{pseudos:Record<string,(element:Element)=>boolean>;createPseudo(factory:(argument:string)=>(element:Element)=>boolean):(element:Element)=>boolean};
  };
}
