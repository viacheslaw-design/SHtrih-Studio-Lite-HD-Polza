/** OAuth PKCE in the trusted extension page. No server, no cookies, no persistent secrets. */
import {AIError,readLimited} from './ai-protocol.js';
export const OAUTH=Object.freeze({authorize:'https://polza.ai/api/auth/authorize',token:'https://polza.ai/api/auth/token',app:'SHtrih Studio Lite HD Polza',path:'polza-callback'});
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
function callbackURL(value){
  let u;try{u=new URL(value);}catch{throw new AIError('oauth','Неверный адрес возврата OAuth.');}
  if(u.protocol!=='https:'||!/^[a-p]{32}\.chromiumapp\.org$/.test(u.hostname)||u.port||u.username||u.password||u.search||u.hash||u.pathname!==`/${OAUTH.path}`)throw new AIError('oauth','Неверный адрес возврата Chromium.');
  return u.href;
}
export async function createOAuthRequest(callback){
  callback=callbackURL(callback);const verifier=random(),state=random();
  const challenge=b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  const url=new URL(OAUTH.authorize);url.search=new URLSearchParams({response_type:'code',callback_url:callback,code_challenge:challenge,code_challenge_method:'S256',state,app_name:OAUTH.app}).toString();
  return {url:url.href,callback,verifier,state};
}
export function readOAuthCallback(value,request){
  let u;try{u=new URL(value);}catch{throw new AIError('oauth','Polza не вернула адрес авторизации. Воспользуйтесь ручным ключом.');}
  if(u.origin+u.pathname!==request.callback||u.username||u.password||u.hash||u.searchParams.getAll('state').length!==1||u.searchParams.get('state')!==request.state)throw new AIError('oauth_state','Проверка адреса и состояния OAuth не прошла. Ключ не получен.');
  if(u.searchParams.has('error'))throw new AIError('oauth_denied','Доступ Polza.ai не подтверждён.');
  const code=u.searchParams.get('code');if(u.searchParams.getAll('code').length!==1||!code||code.length>4096||/[\s\x00-\x1f\x7f]/u.test(code))throw new AIError('oauth','Код авторизации отсутствует или неверен.');
  return code;
}
export async function exchangeOAuthCode(code,request,{signal}={}){
  signal?.throwIfAborted();const controller=new AbortController();const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,25000);
  try{
    const response=await fetch(OAUTH.token,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({grant_type:'authorization_code',code,code_verifier:request.verifier,callback_url:request.callback}),signal:controller.signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
    if(!response.ok||response.redirected){await response.body?.cancel().catch(()=>{});throw new AIError('oauth_token',`Polza не выдала ключ (HTTP ${response.status}). Повторного обмена не было. Проверьте кабинет или используйте ручной ключ.`);}
    const data=JSON.parse(await (await readLimited(response,65536,{signal:controller.signal})).text());
    signal?.throwIfAborted();if(typeof data?.key!=='string'||!/^pza_[A-Za-z0-9_-]{1,4092}$/.test(data.key))throw new AIError('oauth_token','Polza вернула неподдерживаемый формат ключа.');
    return data.key;
  }catch(error){if(error instanceof AIError)throw error;throw new AIError('oauth_token','Обмен кода не завершён. Проверьте кабинет Polza: ключ мог быть создан. Повторного обмена не было.');}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
export async function authorizePolza({signal,identity=globalThis.chrome?.identity}={}){
  if(!identity?.getRedirectURL||!identity?.launchWebAuthFlow)throw new AIError('oauth','В этом браузере нет Chromium Identity API. Введите ключ вручную.');
  const request=await createOAuthRequest(identity.getRedirectURL(OAUTH.path));signal?.throwIfAborted();let result;
  try{result=await identity.launchWebAuthFlow({url:request.url,interactive:true});}catch{throw new AIError('oauth','Вход не завершён. Закройте окно входа или используйте ручной ключ.');}
  signal?.throwIfAborted();return exchangeOAuthCode(readOAuthCallback(result,request),request,{signal});
}
