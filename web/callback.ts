// The provider may append code/state/iss/error, but cannot change callback identity.
export function callbackAllowed(raw:string,registered:readonly string[]){
 try{const url=new URL(raw);if(url.protocol!=="https:"||url.username||url.password||url.hash)return false;url.search="";return registered.includes(url.href);}catch{return false;}
}
