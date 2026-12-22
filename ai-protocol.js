/** Polza.ai compatibility profile. No other provider or implicit network operation. */
import {alphaBounds,retouchRegion,cropFrame,closestAspect,exactAspect,maskGrid} from './retouch.js';
import {decodeImage, inspectImage, canvasBlob, makeCanvas, renderTarget, renderReference, maskBounds} from './core.js';
import {BUILD_VERSION} from './build-meta.js';

import {AI_MODES,AI_ASPECTS,AI_RESOLUTIONS,AI_FORMATS,AI_TARGET_MODES} from './ai-settings.js';
export {AI_MODES,AI_ASPECTS,AI_RESOLUTIONS,AI_FORMATS};
export const POLZA=Object.freeze({site:'https://polza.ai/dashboard',referral:'https://polza.ai/?referral=JiH3INGaYx',
  api:'https://polza.ai/api/v1',catalog:'https://polza.ai/api/v1/models/catalog?search=gemini-nano-banana-3&limit=20',
  media:'https://polza.ai/api/v1/media',balance:'https://polza.ai/api/v2/balance',keyInfo:'https://polza.ai/api/v1/key',model:'google/gemini-nano-banana-3',
  modelPage:'https://polza.ai/models/google/gemini-nano-banana-3'});
export const AI_LIMITS = Object.freeze({inputs:14, inputBytes:8*1048576, inputPixels:48000000, totalInputBytes:24*1048576,
  inputSide:4096, responseBytes:112*1048576, modelBytes:2*1048576, results:4,
  resultBytes:80*1048576, decodeSide:23000, decodePixels:68000000, previewSide:4096,
  // Accepted originals across the active and pending group: at most 183.1 MiB
  // of potential RGBA. Only one full-size canvas per group is retained; all
  // others keep a small thumbnail. Decode work is serial, including selection.
  resultDecodedPixels:48000000, resultDecodedBytes:192000000,
  candidates:8, tracked:256, nodes:30000, depth:12, urlLength:16384,
  totalTime:600000, fileTime:120000, modelTime:25000});
const INSTRUCTIONS = Object.freeze({
  generate:'Создай новое изображение по описанию пользователя. Если приложены изображения, используй их как визуальные референсы, не как целевой кадр.',
  sketch:'Преобразуй первый эскиз в законченное изображение. Сохрани основные объекты, композицию, пропорции и перспективу. Остальные изображения являются отдельными референсами.',
  edit:'Отредактируй первое изображение, используя остальные как отдельные референсы. Верни полный кадр; сохрани геометрию, ракурс и неизменяемые детали.',
  mask:'Выполни ретушь первого изображения по описанию. Верни весь переданный кадр без изменения ракурса, масштаба, положения объектов, границ и пропорций. Не приближай, не кадрируй, не центрируй новый объект. Вся новая деталь должна помещаться в разрешённой области; за её пределами сохрани исходные пиксели. Окончательное ограничение правки выполняется локально.',
  remove:'Удали указанный объект с первого изображения. Восстанови фон, свет и текстуры; не меняй остальную сцену.',
  background:'Замени фон первого изображения по описанию. Сохрани форму, внешность и детали главного объекта, согласуй свет и тени.',
  cutout:'Изолируй указанный объект. Удали фон, сохрани края, волосы и мелкие детали. Если прозрачность доступна, используй настоящий альфа-канал, а не имитацию шахматной сетки; иначе однотонный фон.',
  expand:'Расширь кадр по указанным направлениям и пропорциям. Дорисуй окружающее пространство, не обрезай исходник и не меняй его содержимое.',
  restore:'Восстанови первое фото: устрани дефекты, царапины, выцветание и шум. Сохрани идентичность людей и исходную эпоху.',
  colorize:'Колоризуй первое фото естественными цветами. Сохрани лица, освещение, композицию и исторические детали.',
  style:'Перенеси стиль референса на первое изображение или следуй описанию стиля. Сохрани композицию и узнаваемость объектов.',
  tryon:'Сохрани внешность и позу человека на первом фото; примени одежду или аксессуар из референсов либо описания. Учитывай посадку, свет и материал.',
  text:'Замени только указанные надписи. Воспроизведи заданный текст буквально, сохрани фон, композицию, типографику и перспективу.',
  iterate:'Доработай первый кадр по новой инструкции. Сохрани неупомянутые детали; остальные изображения — референсы.',
  detail:'Генеративно улучши мелкие детали и текстуры, минимизируй артефакты. Сохрани исходную композицию. Не обещай точного восстановления потерянных деталей.',
  merge:'Объедини предоставленные изображения в один цельный реалистичный кадр. Это не коллаж и не контактный лист. Согласуй пропорции, перспективу, освещение и текстуры.'
});
const BRANCHES = new Set(['data','output','content','message','images','image','attachments','text',
  'output_text','choices','result','variants','urls','response','image_url','file_url','download_url','url']);
const IMAGE_FIELDS = new Set(['b64_json','result','image_base64','png_base64','base64','url','image_url','download_url','file_url']);
const B64_FIELDS = new Set(['b64_json','image_base64','png_base64','base64']);
const URL_FIELDS = new Set(['url','image_url','download_url','file_url']);
const KNOWN_FIELDS = [...new Set([...BRANCHES,...IMAGE_FIELDS])];
const HTTP_MESSAGES = Object.freeze({400:'Сервер отклонил параметры запроса.',401:'Ключ не принят. Проверьте API-ключ Polza.ai.',
  402:'Недостаточно средств или исчерпан лимит расходов. Проверьте бюджет в кабинете Polza.ai. Автоматического повтора нет.',403:'Доступ запрещён сервером.',404:'Запрошенный ресурс не найден; ссылка могла истечь.',
  413:'Сервер отклонил слишком большой запрос.',429:'Превышен лимит запросов. Автоматического повтора не будет.',
  500:'Внутренняя ошибка сервера.',502:'Сбой upstream-сервиса Polza.ai.',503:'Сервис временно недоступен.',504:'Сервер не дождался upstream-ответа.'});
const pause = () => new Promise(resolve => setTimeout(resolve,0));

export class AIError extends Error {
  constructor(code,message,details={}) { super(message); this.name='AIError'; this.code=code; Object.assign(this,details); }
}
export function safeError(error,domain='') {
  if (error instanceof AIError) return {code:error.code,message:error.message,domain:error.domain||domain,httpStatus:error.httpStatus||null};
  if (error?.name==='AbortError') return {code:'cancelled',message:'Ожидание отменено. Генерация на сервере могла продолжиться; возврат оплаты не гарантирован.',domain};
  return {code:'decode',message:'Файл не прошёл полное декодирование или проверку размеров. Исходный проект сохранён.',domain};
}
function checkAbort(signal,deadline=Infinity) {
  if (signal?.aborted) throw new AIError('cancelled','Ожидание отменено. Генерация на сервере могла продолжиться; возврат оплаты не гарантирован.');
  if (Date.now()>=deadline) throw new AIError('timeout','Время ожидания истекло. Повторной генерации не было.');
}
export function validKey(value) {
  const key=typeof value==='string'?value.trim():'';
  if (!key || key.length>4096 || /[\s\x00-\x1f\x7f]/u.test(key)) throw new AIError('key','Введите API-ключ Polza.ai без пробелов. Ключ хранится только в памяти этой вкладки.');
  return key;
}
export function validateFileURL(value) {
  if (typeof value!=='string' || !value || value.length>AI_LIMITS.urlLength || /[\s\x00-\x1f\x7f-\x9f\\#]/u.test(value))
    throw new AIError('url','Разрешена только HTTPS-ссылка s3.polza.ai без пробелов, фрагмента и обратных слешей.');
  if (!/^https:\/\/s3\.polza\.ai(?::443)?(?:\/|$)/i.test(value))
    throw new AIError('url','Файл разрешено загружать только с точного домена s3.polza.ai.');
  let url; try { url=new URL(value); } catch { throw new AIError('url','Некорректная ссылка на файл.'); }
  if (url.protocol!=='https:' || url.hostname!=='s3.polza.ai' || (url.port && url.port!=='443') || url.username || url.password || url.hash)
    throw new AIError('url','Ссылка содержит запрещённый домен, порт или реквизиты доступа.');
  return url.href;
}

/** Bounded, allowlisted traversal. It never walks echoed user inputs. */
export function collectCandidates(value) {
  const queue=[], seen=new Set(), stack=[{node:value,depth:0,key:''}];
  const stats={candidates:0,returned:0,failed:0,duplicates:0,omitted:0,visited:0};
  let exhausted=false;
  const add=(kind,text,mime='')=>{
    if (!text || exhausted) return;
    stats.candidates++;
    const identity=kind+'\0'+text;
    if (seen.has(identity)) { stats.duplicates++; return; }
    if (seen.size>=AI_LIMITS.tracked) { stats.omitted++; exhausted=true; return; }
    seen.add(identity);
    if (queue.length>=AI_LIMITS.candidates) { stats.omitted++; return; }
    queue.push({kind,value:text,mime});
  };
  const examine=(text,key)=>{
    if (typeof text!=='string' || !text || text.length>Math.ceil(AI_LIMITS.responseBytes*4/3)+256) return;
    const trimmed=text.trim();
    if(URL_FIELDS.has(key)&&/^https?:\/\//i.test(trimmed)){add('url',text);return;}
    if (/^data:image\//i.test(trimmed)) { add('base64',trimmed); return; }
    if (/^https?:\/\//i.test(trimmed) && !/[\r\n]/.test(trimmed) && !trimmed.includes(' ')) { add('url',trimmed); return; }
    if (B64_FIELDS.has(key) || ((key==='result'||key===''||/^(?:iVBORw0KGgo|\/9j\/|UklGR)/.test(trimmed)) && trimmed.length>=32 && /^[A-Za-z0-9+/=\s]+$/.test(trimmed))) {
      if (trimmed.length>=16) { add('base64',trimmed); return; }
    }
    // Markdown and output_text. A strict URL validator is still used before any GET.
    const urlPattern=/https?:\/\/[^\s<>"'`\)\]\}]+/gi;let match,urlFound=false;
    while(!exhausted&&(match=urlPattern.exec(trimmed))){urlFound=true;add('url',match[0]);}
    if(!urlFound){
      const dataPattern=/data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+/gi;
      while(!exhausted&&(match=dataPattern.exec(trimmed)))add('base64',match[0]);
    }
  };
  while(stack.length && !exhausted) {
    if(stats.visited>=AI_LIMITS.nodes){stats.omitted+=stack.length;break;}
    const {node,depth,key}=stack.pop(); stats.visited++;
    if(depth>AI_LIMITS.depth){stats.omitted++;continue;}
    if(typeof node==='string'){examine(node,key);continue;}
    if(!node || typeof node!=='object')continue;
    if(Array.isArray(node)){
      const left=AI_LIMITS.nodes-stats.visited-stack.length;
      const length=Math.min(node.length,Math.max(0,left));
      stats.omitted+=node.length-length;
      for(let i=length-1;i>=0;i--)stack.push({node:node[i],depth:depth+1,key});
      continue;
    }
    if(node.role==='user'||node.type==='input_image'||node.type==='input_text')continue;
    for(let i=KNOWN_FIELDS.length-1;i>=0;i--){
      const field=KNOWN_FIELDS[i];
      if(Object.hasOwn(node,field))stack.push({node:node[field],depth:depth+1,key:field});
    }
  }
  return {queue,stats};
}
export function base64ToBlob(value,maxBytes=AI_LIMITS.resultBytes) {
  if(typeof value!=='string')throw new AIError('base64','Неверные Base64-данные.');
  let raw=value.trim(), mime='';
  if(raw.startsWith('data:')){
    const match=/^data:(image\/(?:png|jpeg|webp));base64,/i.exec(raw);
    if(!match)throw new AIError('format','Поддерживаются только PNG, JPEG и статический WebP.');
    mime=match[1].toLowerCase(); raw=raw.slice(match[0].length);
  }
  if(raw.length>Math.ceil(maxBytes*4/3)+1024)throw new AIError('size','Закодированный AI-файл превышает разрешённый объём.');
  raw=raw.replace(/\s/g,'');
  if(!raw || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw) || raw.length%4===1)
    throw new AIError('base64','Некорректное кодирование Base64.');
  let bytes;
  try { const binary=atob(raw); if(binary.length>maxBytes)throw new AIError('size','AI-файл превышает 80 МиБ.');
    bytes=new Uint8Array(binary.length); for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  }catch(error){if(error instanceof AIError)throw error;throw new AIError('base64','Base64-файл повреждён.');}
  return new Blob([bytes],{type:mime});
}
export async function readLimited(response,limit,{signal,onLimit}={}) {
  const declared=response.headers.get('Content-Length');
  if(declared!==null){
    const size=Number(declared);
    if(!Number.isSafeInteger(size)||size<0||size>limit){onLimit?.();await response.body?.cancel().catch(()=>{});throw new AIError('size','Ответ превышает допустимый объём или содержит неверный размер.');}
  }
  const chunks=[];let length=0;
  if(!response.body)return new Blob([],{type:response.headers.get('Content-Type')||''});
  const reader=response.body.getReader();
  try{
    while(true){checkAbort(signal);const {done,value}=await reader.read();if(done)break;
      length+=value.byteLength;
      if(length>limit){onLimit?.();await reader.cancel().catch(()=>{});throw new AIError('size','Ответ превысил допустимый объём при загрузке.');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return new Blob(chunks,{type:response.headers.get('Content-Type')||''});
}

/** Every request has its own abort scope. Authorization can only reach the API. */
export async function fetchLimited(url,{key='',method='GET',body,signal,deadline=Infinity,timeout=AI_LIMITS.fileTime,limit=AI_LIMITS.resultBytes,onDispatch}={}) {
  const statusURL=typeof url==='string'&&/^https:\/\/polza\.ai\/api\/v1\/media\/[A-Za-z0-9_-]{1,200}$/.test(url);
  const isAPI=url===POLZA.catalog||url===POLZA.media||url===POLZA.balance||url===POLZA.keyInfo||statusURL;
  const destination=isAPI?url:validateFileURL(url);
  if(!isAPI && method!=='GET')throw new AIError('method','Для готового файла разрешён только GET.');
  if(isAPI && (url===POLZA.media?method!=='POST':method!=='GET'))
    throw new AIError('method','Неподдерживаемая операция API.');
  checkAbort(signal,deadline);
  const headers={Accept:isAPI?'application/json,image/png,image/jpeg,image/webp':'image/png,image/jpeg,image/webp'};
  if(isAPI&&url!==POLZA.catalog)headers.Authorization='Bearer '+validKey(key);
  if(url===POLZA.catalog)headers['Accept-Language']='ru';
  if(method==='POST')headers['Content-Type']='application/json';
  const controller=new AbortController(); let timedOut=false;
  const milliseconds=Math.max(1,Math.min(timeout,deadline-Date.now()));
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},milliseconds);
  const abort=()=>controller.abort(); signal?.addEventListener('abort',abort,{once:true});
  try{
    checkAbort(signal,deadline);onDispatch?.();
    const response=await fetch(destination,{method,headers,body,signal:controller.signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
    if(response.redirected)throw new AIError('redirect','Переадресация запрещена. Откройте оригинал вручную или импортируйте готовый файл.',{domain:isAPI?'polza.ai':'s3.polza.ai'});
    if(!response.ok){let generationId='';if(isAPI){try{const e=JSON.parse(await (await readLimited(response,65536,{signal:controller.signal})).text());generationId=validGenerationId(e?.error?.generation_id)||'';}catch{}}else await response.body?.cancel().catch(()=>{});throw new AIError('http',`HTTP ${response.status}. ${HTTP_MESSAGES[response.status]||'Сервер отклонил запрос.'}`,{httpStatus:response.status,domain:isAPI?'polza.ai':'s3.polza.ai',generationId});}
    return await readLimited(response,limit,{signal:controller.signal,onLimit:()=>controller.abort()});
  }catch(error){
    if(timedOut)throw new AIError('timeout',isAPI?'Истекло время ожидания Polza.ai. Повторный POST не выполнялся.':'Файл не загрузился за отведённое время. Можно повторить только скачивание.',{domain:isAPI?'polza.ai':'s3.polza.ai'});
    if(signal?.aborted||error?.name==='AbortError')throw new AIError('cancelled',method==='POST'?'Ожидание отменено. Генерация на сервере могла продолжиться; возврат оплаты не гарантирован.':'Загрузка отменена. Прежние AI-результаты сохранены.');
    if(error instanceof AIError)throw error;
    throw new AIError('network',isAPI?'Нет ответа Polza.ai: сеть, политика браузера или запрещённый редирект. Автоматического повтора нет.':'Файл недоступен: сеть, CORS или запрещённый редирект. Попробуйте открыть оригинал или импортировать его вручную.',{domain:isAPI?'polza.ai':'s3.polza.ai'});
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
// Only enums explicitly advertised by the model catalog enable native controls.
// Unknown Google-specific fields are never guessed or forwarded.
export function catalogProfile(model){
  const params=model?.top_provider?.parameters||model?.parameters||{};
  const vals=(field,allowed)=>Array.isArray(params[field]?.values)?allowed.filter(v=>params[field].values.includes(v)):[];
  const max=params.images?.max==null?NaN:Number(params.images.max);
  return {aspects:vals('aspect_ratio',AI_ASPECTS),resolutions:vals('image_resolution',AI_RESOLUTIONS.filter(v=>v!=='auto')),
    formats:vals('output_format',AI_FORMATS.filter(v=>v!=='auto')),maxInputs:Number.isInteger(max)&&max>=0?Math.min(14,max):14,
    schema:Boolean(Object.keys(params).length),imagesKnown:Number.isInteger(max)&&max>=0,
    background:vals('background',['TRANSPARENT','transparent']),tasks:vals('task',['UPSCALE','upscale','SVG_LAYERING','svg_layering']),
    thinking:vals('thinking_level',['MINIMAL','MEDIUM','HIGH','minimal','medium','high'])};
}
export async function checkModels(key,{signal}={}) {
  validKey(key);
  const blob=await fetchLimited(POLZA.catalog,{signal,timeout:AI_LIMITS.modelTime,limit:AI_LIMITS.modelBytes});
  let json;try{json=JSON.parse(await blob.text());}catch{throw new AIError('json','Каталог моделей вернул некорректный JSON.');}
  const models=Array.isArray(json)?json:json?.data;
  if(!Array.isArray(models)||models.length>30000)throw new AIError('catalog','Каталог моделей имеет неподдерживаемую структуру.');
  const model=models.find(item=>item&&item.id===POLZA.model);
  const account=await readBalance(key,{signal});
  return {found:Boolean(model),count:models.length,profile:catalogProfile(model),...account};
}
export async function readBalance(key,{signal}={}) {
  const balance=await fetchLimited(POLZA.balance,{key,signal,timeout:AI_LIMITS.modelTime,limit:65536});
  let account;try{account=JSON.parse(await balance.text());}catch{throw new AIError('json','Баланс вернул некорректный JSON.');}
  const available=Number(account?.available),amount=Number(account?.amount);
  if(account?.available==null||!Number.isFinite(available)||account?.amount==null||!Number.isFinite(amount))throw new AIError('balance','Ответ баланса не распознан.');
  return {available,amount};
}
export function parseKeyInfo(data){
  const money=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  const periods={daily:'usage_daily',weekly:'usage_weekly',monthly:'usage_monthly',never:'usage'};
  if(!data||!['usage','usage_daily','usage_weekly','usage_monthly'].every(k=>money(data[k])))throw new AIError('key_info','Ответ о расходах ключа не распознан.');
  if(data.limit===null&&data.limit_remaining===null&&data.limit_reset===null)return {limit:null,remaining:null,period:null,spent:null,daily:data.usage_daily};
  if(!money(data.limit)||!money(data.limit_remaining)||!Object.hasOwn(periods,data.limit_reset))throw new AIError('key_info','Ответ о лимите ключа не распознан.');
  return {limit:data.limit,remaining:data.limit_remaining,period:data.limit_reset,spent:data[periods[data.limit_reset]],daily:data.usage_daily};
}
export async function readKeyInfo(key,{signal}={}){
  const blob=await fetchLimited(POLZA.keyInfo,{key,signal,timeout:AI_LIMITS.modelTime,limit:65536});
  let data;try{data=JSON.parse(await blob.text());}catch{throw new AIError('json','Ответ о лимите ключа не распознан.');}
  return parseKeyInfo(data);
}

export function selectAILayers(doc,mode) {
  if(!Object.hasOwn(AI_MODES,mode))throw new AIError('mode','Выберите поддерживаемую AI-задачу.');
  if(mode==='generate')return [];
  const eligible=doc.layers.filter(layer=>layer.visible && layer.aiSend && layer.raster);
  if(mode==='merge'){
    return eligible;
  }
  const target=doc.layers.find(layer=>layer.id===doc.activeId);
  if(!target||!target.visible||!target.aiSend||!target.raster)throw new AIError('target','Выберите видимый непустой слой и включите его кнопку AI.');
  if(AI_TARGET_MODES.includes(mode)&&mode!=='sketch'&&target.locked)throw new AIError('locked','Цель заблокирована. Снимите замок перед редактированием.');
  if(mode==='mask'&&(!target.mask||!maskBounds(target.mask,doc.width,doc.height)))throw new AIError('mask','Для точной ретуши нарисуйте непустую маску на выбранном слое.');
  return [target,...eligible.filter(layer=>layer.id!==target.id)];
}
export function buildPrompt({mode,aspect,prompt,inputs=[],bounds,w,h,grid,sizeAspect=aspect}) {
  if(!Object.hasOwn(AI_MODES,mode)||!AI_ASPECTS.includes(aspect)||!AI_ASPECTS.includes(sizeAspect))throw new AIError('settings','Неверная задача или пропорции AI.');
  if(mode==='mask'&&aspect!=='auto')throw new AIError('settings','Для точной AI-ретуши доступен только режим «Авто».');
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>11000)throw new AIError('prompt','Введите описание от 1 до 11 000 символов.');
  const target=inputs.find(item=>item.isTarget);
  const hasTargetFrame=Number.isInteger(target?.frameWidth)&&target.frameWidth>0&&Number.isInteger(target?.frameHeight)&&target.frameHeight>0;
  let framing;
  if(mode==='mask'){
    const nearest=sizeAspect==='auto'?'':` Ближайший стандартный формат ${sizeAspect} — только справочная подсказка, не требование к результату.`;
    framing=`Пропорции: Авто. Точный отправляемый фрагмент исходного кадра: ${w} × ${h} px. Сохрани его геометрию, границы, ракурс, масштаб и прозрачные области; не кадрируй, не растягивай, не увеличивай холст и не меняй исходную композицию.${nearest}`;
  }else if(aspect==='auto'&&mode==='generate'){
    framing='Пропорции: Авто. Самостоятельно выбери подходящий формат и композицию по описанию пользователя и сюжету. Холст редактора не задаёт формат результата. Не добавляй рамки, поля или полосы.';
  }else if(aspect==='auto'&&mode==='sketch'){
    framing=hasTargetFrame?`Пропорции: Авто. Первый целевой эскиз имеет размер ${target.frameWidth} × ${target.frameHeight} px. Сохрани его фактическое соотношение сторон, композицию, расположение объектов и перспективу. Остальные изображения используй только как отдельные референсы; не подменяй геометрию эскиза форматом референса.`:'Пропорции: Авто. Ориентируйся на фактические пропорции, композицию и перспективу первого целевого эскиза; остальные изображения используй только как референсы.';
  }else if(aspect==='auto'&&mode==='expand'){
    framing='Пропорции: Авто. Подбери расширенный кадр по инструкции пользователя; исходная область не должна быть обрезана.';
  }else if(aspect==='auto'&&AI_TARGET_MODES.includes(mode)){
    framing=hasTargetFrame?`Пропорции: Авто. Первый целевой кадр имеет размер ${target.frameWidth} × ${target.frameHeight} px. Сохрани его фактическое соотношение сторон, границы, ракурс, масштаб, композицию и все неизменяемые детали. Не превращай кадр в стандартный формат, не кадрируй, не растягивай и не увеличивай холст. Остальные изображения используй только как референсы.`:'Пропорции: Авто. Сохрани фактические пропорции, границы, ракурс и композицию первого целевого кадра; остальные изображения используй только как референсы.';
  }else if(aspect==='auto'&&mode==='merge'){
    framing='Пропорции: Авто. Выбери формат единого итогового кадра по описанию, содержимому и общей композиции. Ни одно отдельное референсное изображение не должно автоматически задавать формат. Создай цельную композицию без коллажа, рамок и полос.';
  }else{
    framing=`Желаемое соотношение сторон: ${aspect}. Соблюдай выбранный формат без рамок, полей и полос.`;
  }
  const lines=[INSTRUCTIONS[mode],framing];
  for(let i=0;i<inputs.length;i++){
    const item=inputs[i];lines.push(`Изображение №${i+1}: ${item.layerIndex?'@Слой'+item.layerIndex:'внешний референс'} — ${String(item.name).replace(/[\r\n\x00-\x1f]/g,' ').slice(0,100)}${item.isTarget?' (цель)':' (референс)'}.`);
  }
  if(mode==='mask'){
    if(!bounds||!w||!h)throw new AIError('mask','Пустая маска не может быть отправлена.');
    const percent=(v,whole)=>(v/whole*100).toFixed(2);
    lines.push(`Прямоугольник области ретуши в процентах полного переданного кадра (Изображение №1): X=${percent(bounds.x,w)}%, Y=${percent(bounds.y,h)}%, ширина=${percent(bounds.width,w)}%, высота=${percent(bounds.height,h)}%. Точная маска применяется локально и не передаётся изображением.`);
    if(grid)lines.push('Приблизительная карта разрешённой формы по всему ПЕРВОМУ переданному кадру, сверху вниз, слева направо: # — основная область, + — частичное покрытие, . — запрет. Размести всю новую деталь внутри #/+; не рисуй символы на результате.',grid);
  }
  lines.push('Описание пользователя:',prompt.trim());return lines.join('\n');
}
export function buildRequest({mode,aspect,prompt,useNativeSize=true,sizeAspect=aspect,resolution='auto',outputFormat='auto',profile=null},dataURLs=[]) {
  if(!Object.hasOwn(AI_MODES,mode)||!AI_ASPECTS.includes(aspect)||!AI_ASPECTS.includes(sizeAspect)||!AI_RESOLUTIONS.includes(resolution)||!AI_FORMATS.includes(outputFormat))throw new AIError('settings','Неверные параметры запроса.');
  if(mode==='mask'&&aspect!=='auto')throw new AIError('settings','Для точной AI-ретуши доступен только режим «Авто».');
  if(typeof prompt!=='string'||!prompt||prompt.length>20000)throw new AIError('prompt','Некорректный подготовленный текст.');
  const limit=Math.min(AI_LIMITS.inputs,profile?.maxInputs??AI_LIMITS.inputs);
  if(dataURLs.length>limit||(mode!=='generate'&&dataURLs.length<1)||(mode==='merge'&&dataURLs.length<2))throw new AIError('inputs','Неверное число AI-входов или лимит каталога Polza.');
  const input={prompt};
  const ratio=mode==='mask'?(useNativeSize?sizeAspect:'auto'):aspect;
  if(profile?.aspects?.includes(ratio))input.aspect_ratio=ratio;
  if(resolution!=='auto'){
    if(!profile?.resolutions?.includes(resolution))throw new AIError('settings','Разрешение не подтверждено каталогом Polza. Выберите «Авто» или проверьте связь.');
    input.image_resolution=resolution;
  }
  if(outputFormat!=='auto'){
    if(!profile?.formats?.includes(outputFormat))throw new AIError('settings','Формат не подтверждён каталогом Polza.');
    input.output_format=outputFormat;
  }
  if(dataURLs.length){input.images=dataURLs.map(data=>{if(!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(data))throw new AIError('input','AI-вход должен быть PNG или JPEG data URL.');return {type:'base64',data};});}
  // Real transparency only when advertised. Otherwise the cutout prompt requests an isolated object.
  if(mode==='cutout'&&outputFormat!=='jpeg'&&profile?.background?.length)input.background=profile.background[0];
  return {model:POLZA.model,input,async:true,provider:{require_parameters:true,allow_fallbacks:false}};
}
async function canvasContent(canvas,{signal,opaque=false}={}) {
  const ctx=canvas.getContext('2d',{willReadFrequently:true});let nonempty=false;
  for(let y=0;y<canvas.height;y+=128){
    checkAbort(signal);const data=ctx.getImageData(0,y,canvas.width,Math.min(128,canvas.height-y)).data;
    for(let i=3;i<data.length;i+=4){if(opaque&&data[i]!==255)return false;if(!opaque&&data[i]!==0)return true;nonempty||=data[i]!==0;}
    await pause();
  }
  return opaque||nonempty;
}
function scaleCopy(source,w,h){const canvas=makeCanvas(w,h),ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,w,h);return canvas;}
async function encodeInput(source,initialFactor,signal) {
  let factor=Math.min(1,initialFactor,4096/source.width,4096/source.height);let temporary=null;
  try{
    for(let attempt=0;attempt<42;attempt++){
      checkAbort(signal);
      const width=Math.max(1,Math.floor(source.width*factor)),height=Math.max(1,Math.floor(source.height*factor));
      if(temporary){temporary.width=1;temporary.height=1;temporary=null;}
      const canvas=(width===source.width && height===source.height)?source:(temporary=scaleCopy(source,width,height));
      let blob=await canvasBlob(canvas,'image/png');
      if(blob.size>AI_LIMITS.inputBytes && await canvasContent(canvas,{signal,opaque:true})){
        for(const quality of [1,.98,.96,.93,.9]){checkAbort(signal);const jpeg=await canvasBlob(canvas,'image/jpeg',quality);if(jpeg.type==='image/jpeg'&&jpeg.size<=AI_LIMITS.inputBytes){blob=jpeg;break;}}
      }
      if(blob.size<=AI_LIMITS.inputBytes){
        const decoded=await decodeImage(blob,{maxBytes:AI_LIMITS.inputBytes,maxSide:AI_LIMITS.inputSide,maxPixels:16777216,signal});
        try{if(decoded.width!==width||decoded.height!==height)throw new AIError('input','Декодированные размеры AI-входа не совпали.');}
        finally{decoded.canvas.width=1;decoded.canvas.height=1;}
        checkAbort(signal);return {blob,width,height,mime:blob.type};
      }
      if(width===1&&height===1)throw new AIError('size','Не удалось подготовить вход в пределах 8 МиБ.');
      factor*=.85;await pause();
    }
    throw new AIError('size','Не удалось уложить AI-вход в установленный бюджет.');
  }finally{if(temporary){temporary.width=1;temporary.height=1;}}
}
/** Local-only preparation; the frozen context is never added to project storage. */
export async function prepareAI(doc,revision,{signal,onProgress,localRetouch=false,references=[],profile=null}={}) {
  const {mode,prompt}=doc.settings;let aspect=doc.settings.aspect,sizeAspect=doc.settings.aspect;
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>11000)throw new AIError('prompt','Введите описание от 1 до 11 000 символов.');
  const layers=selectAILayers(doc,mode),target=AI_TARGET_MODES.includes(mode)?layers[0]:null;
  const maxInputs=Math.min(AI_LIMITS.inputs,profile?.maxInputs??AI_LIMITS.inputs);
  if(layers.length+references.length>maxInputs)throw new AIError('inputs',`Выбрано ${layers.length+references.length} входов; допустимо ${maxInputs}. Отключите лишние слои AI или удалите референсы.`);
  const context={revision,targetId:target?.id||null,w:doc.width,h:doc.height,mode,
    source:null,mask:mode==='mask'?new Uint8Array(target.mask):null,feather:doc.settings.feather};
  const sources=[],inputs=[];let cropped=null;
  try{
    if(target){onProgress?.('Фиксация исходного кадра…');context.source=await renderTarget(doc,target);}
    if(mode==='mask'){
      context.contentBounds=await alphaBounds(context.source,{signal});
      const bounds=maskBounds(context.mask,context.w,context.h);
      context.localRegion=Boolean(localRetouch);context.region=retouchRegion(context.w,context.h,bounds,context.contentBounds,localRetouch);
      aspect='auto';sizeAspect=closestAspect(context.region.width,context.region.height);
      if(localRetouch)cropped=cropFrame(context.source,context.region);
    }
    for(let i=0;i<layers.length;i++){
      checkAbort(signal);const layer=layers[i],isTarget=layer===target;
      const canvas=isTarget?(cropped||context.source):await renderReference(layer);
      if(!canvas||!await canvasContent(canvas,{signal})){if(isTarget)throw new AIError('target','Целевой слой не содержит видимых пикселей в пределах холста.');continue;}
      sources.push({canvas,layer,isTarget});
    }
    if(mode==='merge'&&sources.length+references.length<2)throw new AIError('inputs','Для объединения нужны хотя бы два изображения (слои или файлы).');
    const pixels=sources.reduce((sum,item)=>sum+item.canvas.width*item.canvas.height,0);
    const commonFactor=Math.min(1,Math.sqrt(AI_LIMITS.inputPixels/Math.max(1,pixels+references.length*16777216)));
    for(let i=0;i<sources.length;i++){
      const {canvas,layer,isTarget}=sources[i];onProgress?.(`Подготовка входа ${i+1} из ${sources.length}…`);
      const encoded=await encodeInput(canvas,commonFactor,signal);
      inputs.push({...encoded,name:layer.name,layerId:layer.id,layerIndex:doc.layers.findIndex(item=>item.id===layer.id)+1,isTarget,
        sourceWidth:layer.width,sourceHeight:layer.height,frameWidth:canvas.width,frameHeight:canvas.height});
    }
    for(let i=0;i<references.length;i++){
      checkAbort(signal);const file=references[i];onProgress?.(`Подготовка внешнего референса ${i+1} из ${references.length}…`);
      const decoded=await decodeImage(file,{maxBytes:32*1048576,maxSide:8192,maxPixels:32000000,signal,previewSide:4096});
      try{if(!await canvasContent(decoded.canvas,{signal}))throw new AIError('input','Внешний референс полностью прозрачен.');
        const encoded=await encodeInput(decoded.canvas,commonFactor,signal);
        inputs.push({...encoded,name:file.name||`Референс ${i+1}`,layerId:null,layerIndex:null,isTarget:false,sourceWidth:decoded.width,sourceHeight:decoded.height,frameWidth:decoded.canvas.width,frameHeight:decoded.canvas.height});
      }finally{decoded.canvas.width=decoded.canvas.height=1;}
    }
    if(inputs.reduce((sum,item)=>sum+item.blob.size,0)>AI_LIMITS.totalInputBytes)throw new AIError('size','Суммарный бюджет AI-входов 24 МиБ. Уменьшите число или размер референсов.');
    checkAbort(signal);
    const fullBounds=context.mask?maskBounds(context.mask,context.w,context.h):null;
    const r=context.region||{x:0,y:0,width:context.w,height:context.h};
    const bounds=fullBounds?{...fullBounds,x:fullBounds.x-r.x,y:fullBounds.y-r.y}:null;
    const grid=context.mask?maskGrid(context.mask,context.w,context.h,r):null;
    const command=buildPrompt({mode,aspect,sizeAspect,prompt,inputs,bounds,w:r.width,h:r.height,grid});
    if(['expand','detail'].includes(mode)&&context.source){context.source.width=context.source.height=1;context.source=null;context.targetId=null;}
    return {context,inputs,prompt:command,mode,aspect,sizeAspect,useNativeSize:mode!=='mask'||exactAspect(r.width,r.height,sizeAspect),resolution:doc.settings.resolution||'auto',outputFormat:doc.settings.outputFormat||'auto',profile,totalBytes:inputs.reduce((sum,item)=>sum+item.blob.size,0),
      totalPixels:inputs.reduce((sum,item)=>sum+item.width*item.height,0),consumed:false};
  }catch(error){if(context.source){context.source.width=1;context.source.height=1;}throw error;}finally{if(cropped)cropped.width=cropped.height=1;}
}
export async function blobDataURL(blob,{signal,deadline=Infinity}={}) {
  checkAbort(signal,deadline);const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';
  for(let i=0;i<bytes.length;i+=32768){checkAbort(signal,deadline);binary+=String.fromCharCode(...bytes.subarray(i,i+32768));if(i%1048576===0)await pause();}
  checkAbort(signal,deadline);return `data:${blob.type};base64,${btoa(binary)}`;
}
export function validGenerationId(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(value)?value:'';}
function safeResponseID(json){const id=json?.id??json?.response?.id;return typeof id==='string'&&/^[A-Za-z0-9_.:-]{1,200}$/.test(id)?id:'';}
export async function parseResponse(blob,context=null) {
  if(!(blob instanceof Blob)||blob.size>AI_LIMITS.responseBytes)throw new AIError('size','Ответ AI превышает 112 МиБ.');
  const first=new Uint8Array(await blob.slice(0,16).arrayBuffer());
  const binary=(first[0]===137&&first[1]===80&&first[2]===78&&first[3]===71)||(first[0]===255&&first[1]===216)||(first[0]===82&&first[1]===73&&first[2]===70&&first[3]===70);
  let parsed,id='',cost=null;
  if(binary)parsed={queue:[{kind:'blob',blob}],stats:{candidates:1,returned:0,failed:0,duplicates:0,omitted:0,visited:0}};
  else{
    const text=await blob.text();let value;
    if(/^[\s]*[\[{]/.test(text)||blob.type.toLowerCase().includes('json')){
      try{value=JSON.parse(text);}catch{throw new AIError('json','Ответ Polza.ai получен, но JSON повреждён. Повторный POST не выполнялся.');}
      id=safeResponseID(value);if(value?.usage?.cost_rub!=null&&Number.isFinite(Number(value.usage.cost_rub)))cost=Number(value.usage.cost_rub);
      if(value?.object==='media.generation'||value?.status){if(value.status!=='completed')throw new AIError('status','Генерация ещё не завершена или завершилась ошибкой.');value=value.data;}
    }else value=text;
    parsed=collectCandidates(value);
  }
  return {...parsed,id,cost,context,results:[],failures:[],links:[],resolvedURLs:new Set(),receivedAt:Date.now()};
}
async function jsonMedia(blob){try{return JSON.parse(await blob.text());}catch{throw new AIError('json','Polza вернула некорректный JSON. Повторный POST не выполнялся.');}}
function waitPoll(ms,signal){return new Promise((resolve,reject)=>{if(signal?.aborted){reject(new AIError('cancelled','Ожидание отменено.'));return;}const stop=()=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);reject(new AIError('cancelled','Ожидание отменено.'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);signal?.addEventListener('abort',stop,{once:true});});}
async function completedMedia(initial,key,{signal,deadline,onProgress,onId,pollInterval=4000}={}){
  let value=initial,id=validGenerationId(value?.id);if(id===key||id.includes(key))id='';if(id)onId?.(id);
  while(value?.status==='pending'||value?.status==='processing'){
    if(!id)throw new AIError('status','Polza не вернула допустимый ID задания.');
    onProgress?.(value.status==='pending'?'Polza: в очереди…':'Polza: генерация…');
    checkAbort(signal,deadline);await waitPoll(Math.min(pollInterval,Math.max(0,deadline-Date.now())),signal);checkAbort(signal,deadline);
    value=await jsonMedia(await fetchLimited(`${POLZA.media}/${id}`,{key,signal,deadline,timeout:AI_LIMITS.modelTime,limit:AI_LIMITS.responseBytes}));
    if(validGenerationId(value?.id)!==id)throw new AIError('status','ID ответа статуса не совпал с заданием.');
  }
  if(value?.status==='failed'||value?.status==='cancelled')throw new AIError('generation_failed',`Polza: задание ${value.status==='failed'?'завершилось ошибкой':'отменено'}. Проверьте историю и баланс в кабинете.`,{generationId:id});
  if(value?.status!=='completed'||!id)throw new AIError('status','Неизвестный статус или отсутствует ID генерации.');
  if(value.model&&value.model!==POLZA.model)throw new AIError('model','В ответе указана другая модель.');
  return value;
}
async function packetFromMedia(value,key,context){
  const packet=await parseResponse(new Blob([JSON.stringify({id:value.id,status:value.status,object:'media.generation',data:value.data,usage:value.usage})],{type:'application/json'}),context);
  if(packet.id.includes(key))packet.id='';
  packet.queue=packet.queue.filter(candidate=>{
    if(candidate.kind==='url'&&(candidate.value.includes(key)||candidate.value.includes(encodeURIComponent(key)))){packet.failures.push({code:'unsafe_link',message:'Ссылка содержит реквизиты API и отклонена.',domain:'s3.polza.ai',url:''});return false;}return true;});
  packet.origin='generation';return packet;
}
export async function recoverGeneration(id,key,{signal,deadline=Date.now()+AI_LIMITS.totalTime,onProgress,pollInterval,context=null}={}){
  key=validKey(key);id=validGenerationId(id);if(!id||id.includes(key))throw new AIError('id','Введите ID генерации Polza.');
  const initial=await jsonMedia(await fetchLimited(`${POLZA.media}/${id}`,{key,signal,deadline,timeout:AI_LIMITS.modelTime,limit:AI_LIMITS.responseBytes}));
  if(initial.id!==id)throw new AIError('status','ID ответа не совпадает с запросом.');
  const value=await completedMedia(initial,key,{signal,deadline,onProgress,pollInterval});return packetFromMedia(value,key,context);
}
export async function requestGeneration(prepared,key,{signal,deadline=Date.now()+AI_LIMITS.totalTime,onProgress,onAttempt,pollInterval}={}) {
  const dataURLs=[];let body=null,sentAt=null,id='';
  const startedAt=Date.now(),attempt=(phase,extra={})=>onAttempt?.({phase,startedAt,sentAt,id,...extra});
  try{
    key=validKey(key);onProgress?.('Подготовка сетевого тела…');
    for(const input of prepared.inputs){checkAbort(signal,deadline);dataURLs.push(await blobDataURL(input.blob,{signal,deadline}));}
    checkAbort(signal,deadline);body=JSON.stringify(buildRequest(prepared,dataURLs));
    onProgress?.('Отправка в Polza.ai…');
    const initial=await jsonMedia(await fetchLimited(POLZA.media,{key,method:'POST',body,signal,deadline,timeout:AI_LIMITS.modelTime+35000,limit:AI_LIMITS.responseBytes,onDispatch(){sentAt=Date.now();attempt('sent');}}));
    const value=await completedMedia(initial,key,{signal,deadline,onProgress,pollInterval,onId(value){id=value;attempt('sent');}});
    const packet=await packetFromMedia(value,key,prepared.context);attempt('received');return packet;
  }catch(error){
    const possibleId=validGenerationId(error?.generationId);if(possibleId&&!possibleId.includes(key))id=possibleId;
    const rejected=error instanceof AIError&&(error.code==='generation_failed'||(!id&&error.code==='http'&&error.httpStatus>=400&&error.httpStatus<500&&![408,409].includes(error.httpStatus)));
    attempt(sentAt===null?'not-sent':rejected?'rejected':'uncertain',{code:error instanceof AIError?error.code:error?.name==='AbortError'?'cancelled':'local',httpStatus:error?.httpStatus||null});
    if(sentAt===null&&(error?.name==='AbortError'||error?.code==='cancelled'))throw new AIError('cancelled','Отправка отменена до сетевого запроса. POST не выполнялся.');
    throw error;
  }finally{dataURLs.length=0;body=null;}
}
export async function hashBlob(blob){const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');}
const releaseCanvas=canvas=>{if(canvas)canvas.width=canvas.height=1;};
let resultDecodeQueue=Promise.resolve();
async function decodeAIImage(blob,{signal,deadline=Infinity}={}){
  const previous=resultDecodeQueue;let unlock;resultDecodeQueue=new Promise(resolve=>{unlock=resolve;});
  await previous;let decoded;
  try{checkAbort(signal,deadline);decoded=await decodeImage(blob,{maxBytes:AI_LIMITS.resultBytes,maxSide:AI_LIMITS.decodeSide,maxPixels:AI_LIMITS.decodePixels,signal,previewSide:AI_LIMITS.previewSide});checkAbort(signal,deadline);return decoded;}
  catch(error){releaseCanvas(decoded?.canvas);throw error;}finally{unlock();}
}
function resultThumbnail(source){
  const canvas=makeCanvas(96,72),ctx=canvas.getContext('2d'),scale=Math.min(96/source.width,72/source.height);
  try{ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(source,(96-source.width*scale)/2,(72-source.height*scale)/2,source.width*scale,source.height*scale);return canvas;}
  catch(error){releaseCanvas(canvas);throw error;}
}
export function packetDecodedPixels(packet){return packet?.results.reduce((sum,item)=>sum+(item.previewPixels??item.width*item.height),0)||0;}
export function trimPacketCanvases(packet,keep=null){
  for(const result of packet?.results||[])if(result!==keep&&result.canvas){releaseCanvas(result.canvas);result.canvas=null;}
}
export function releasePacketResults(packet){
  if(!packet||packet.disposed)return;packet.disposed=true;trimPacketCanvases(packet);
  for(const result of packet.results){releaseCanvas(result.thumbnail);result.thumbnail=null;}
  packet.queue=[];
}
/** Re-decode only a previously fully verified original when selected for viewing.
    Download uses its immutable Blob directly and never calls this function. */
export async function ensureResultCanvas(packet,result,{signal,deadline=Infinity}={}){
  checkAbort(signal,deadline);
  if(packet?.disposed||!packet?.results.includes(result)||!result?.validated)throw new AIError('changed','AI-результат уже закрыт или не прошёл проверку.');
  if(result.canvas)return result.canvas;
  const decoded=await decodeAIImage(result.blob,{signal,deadline});
  try{
    checkAbort(signal,deadline);
    if(packet.disposed||!packet.results.includes(result))throw new AIError('changed','Выбор AI-результата изменился.');
    if(decoded.width!==result.width||decoded.height!==result.height||decoded.mime!==result.mime)throw new AIError('decode','Повторное декодирование не совпало с проверенным оригиналом.');
    trimPacketCanvases(packet,result);result.canvas=decoded.canvas;return result.canvas;
  }catch(error){releaseCanvas(decoded.canvas);throw error;}
}
/** Decode every candidate before counting it as a result; failures never occupy a slot. */
export async function resolvePacket(packet,{signal,deadline=Date.now()+AI_LIMITS.totalTime,onProgress,queue=packet.queue,reservedPixels=0}={}) {
  if(!Number.isSafeInteger(reservedPixels)||reservedPixels<0||reservedPixels>AI_LIMITS.resultDecodedPixels)throw new AIError('decoded_budget','Недопустимый бюджет уже удерживаемых AI-результатов.');
  let total=packet.results.reduce((sum,item)=>sum+item.blob.size,0);
  let decodedPixels=packetDecodedPixels(packet);
  const hashes=new Set(packet.results.map(item=>item.hash));
  const candidates=queue.slice(0,AI_LIMITS.candidates);
  for(let i=0;i<candidates.length;i++){
    const candidate=candidates[i];let link='',decodedCanvas=null,thumbnail=null;
    try{
      checkAbort(signal,deadline);
      if(packet.results.length>=AI_LIMITS.results){packet.stats.omitted++;continue;}
      onProgress?.(`Проверка изображения ${i+1} из ${candidates.length}…`);
      let blob;
      if(candidate.kind==='url'){
        link=validateFileURL(candidate.value);
        if(!packet.links.includes(link))packet.links.push(link);
        blob=await fetchLimited(link,{signal,deadline,timeout:AI_LIMITS.fileTime,limit:AI_LIMITS.resultBytes});
      }else if(candidate.kind==='base64')blob=base64ToBlob(candidate.value);
      else if(candidate.kind==='blob')blob=candidate.blob;
      else throw new AIError('format','Неизвестный формат кандидата.');
      if(!blob || blob.size===0 || blob.size>AI_LIMITS.resultBytes)throw new AIError('size','AI-файл пуст или больше 80 МиБ.');
      const hash=await hashBlob(blob);checkAbort(signal,deadline);
      if(hashes.has(hash)){packet.stats.duplicates++;if(link)packet.resolvedURLs.add(link);continue;}
      if(total+blob.size>AI_LIMITS.resultBytes)throw new AIError('budget','Суммарный размер пригодных вариантов превысил 80 МиБ. Скачайте имеющиеся оригиналы и импортируйте файл отдельно.');
      const info=inspectImage(new Uint8Array(await blob.arrayBuffer()));const factor=Math.min(1,AI_LIMITS.previewSide/info.width,AI_LIMITS.previewSide/info.height),pixels=Math.max(1,Math.floor(info.width*factor))*Math.max(1,Math.floor(info.height*factor));
      if(decodedPixels+reservedPixels+pixels>AI_LIMITS.resultDecodedPixels)throw new AIError('decoded_budget','Общий лимит AI-предпросмотров — 48 млн пикселей (183,1 МиБ RGBA). Прежние результаты сохранены. Скачайте и подтвердите их, закройте ненужную группу и импортируйте этот файл отдельно.');
      const decoded=await decodeAIImage(blob,{signal,deadline});
      decodedCanvas=decoded.canvas;
      checkAbort(signal,deadline);
      if(packet.disposed)throw new AIError('changed','Пакет AI-результатов уже закрыт.');
      thumbnail=resultThumbnail(decoded.canvas);
      // Preserve original bytes; MIME comes from the verified file, not a remote header.
      const original=new Blob([blob],{type:decoded.mime});
      const keepCanvas=!packet.results.some(item=>item.canvas);
      packet.results.push({blob:original,canvas:keepCanvas?decoded.canvas:null,thumbnail,width:decoded.width,height:decoded.height,previewPixels:pixels,mime:decoded.mime,hash,sourceURL:link,validated:true,downloadState:'unsaved',applied:false});
      if(!keepCanvas)releaseCanvas(decodedCanvas);
      decodedCanvas=null;thumbnail=null;total+=original.size;decodedPixels+=pixels;hashes.add(hash);if(link)packet.resolvedURLs.add(link);
      packet.failures=packet.failures.filter(item=>!link||item.url!==link);
    }catch(error){
      releaseCanvas(decodedCanvas);releaseCanvas(thumbnail);
      const issue=safeError(error,link?'s3.polza.ai':'');
      packet.failures.push({...issue,url:link,index:i+1});
      if(issue.code==='cancelled'||issue.code==='timeout'&&Date.now()>=deadline)break;
    }
    await pause();
  }
  packet.stats.returned=packet.results.length;packet.stats.failed=packet.failures.length;packet.stats.decodedPixels=decodedPixels;packet.stats.decodedBytes=decodedPixels*4;
  packet.queue=[];return packet;
}
export function packetDiagnostics(packet){
  return JSON.stringify({app:`SHtrih Lite HD ${BUILD_VERSION}`,provider:'Polza.ai',responseId:packet.id||null,costRub:packet.cost??null,counts:packet.stats,
    errors:packet.failures.map(item=>({code:item.code,httpStatus:item.httpStatus||null,domain:item.domain||null})),
    validFiles:packet.results.map(item=>({width:item.width,height:item.height,mime:item.mime,bytes:item.blob.size})),
    automaticPostRetry:false},null,2);
}
