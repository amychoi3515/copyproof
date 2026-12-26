export const normalize=(value:string)=>value.normalize("NFC").replace(/[\s\u00a0\u202f]+/gu," ").trim();
