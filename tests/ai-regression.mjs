import assert from 'node:assert/strict';
import {createDocument,DEFAULT_SETTINGS,validateDocument} from '../core.js';
import {POLZA,AI_ASPECTS,prepareAI,buildRequest,buildPrompt} from '../ai-protocol.js';
import {encodeProject,decodeProject} from '../project.js';
import {mountAI} from '../ai.js';
const ref='https://polza.ai/?referral=JiH3INGaYx';let count=0;
function pass(s){console.log('PASS',++count,s)}
assert.equal(DEFAULT_SETTINGS.aspect,'auto');let doc=createDocument(32,24);assert.equal(doc.settings.aspect,'auto');validateDocument(doc);pass('new document defaults');
for(const ratio of AI_ASPECTS){doc.settings.aspect=ratio;const decoded=await decodeProject(await encodeProject(doc));assert.equal(decoded.settings.aspect,ratio)}pass('all 15 project aspect settings survive V1 encoding/decoding');
doc.settings.aspect='auto';doc.settings.prompt='Test landscape';const prepared=await prepareAI(doc,1);assert.equal(prepared.aspect,'auto');assert.match(prepared.prompt,/Пропорции: Авто/);assert.equal(prepared.inputs.length,0);assert.deepEqual(buildRequest(prepared).input,{prompt:prepared.prompt});assert.equal(buildRequest(prepared).async,true);pass('generation Auto request has no size');
for(const ratio of AI_ASPECTS.filter(r=>r!=='auto'))assert.equal(buildRequest({...prepared,aspect:ratio,sizeAspect:ratio,profile:{aspects:[ratio]}}).input.aspect_ratio,ratio);pass('14 native ratios gated by catalog');
for(const mode of ['generate','edit','sketch','merge','mask'])assert.match(buildPrompt({mode,aspect:'auto',prompt:'test',bounds:{x:0,y:0,width:4,height:4},w:32,h:24}),/Пропорции: Авто/);pass('5 Auto prompt modes');
assert.equal(POLZA.referral,ref);assert.equal(POLZA.media,'https://polza.ai/api/v1/media');pass('referral separate from API endpoints');
// Minimal DOM model for exercising actual mounted AI event handlers, not browser rendering.
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.dataset={};this.listeners={};this.hidden=false;this.disabled=false;this.value='';this.className='';this.textContent='';this.classList={add:(...args)=>{this.className+=' '+args.join(' ')}};this.isConnected=true;this.open=false;}
 setAttribute(k,v){this.attributes[k]=String(v);if(k==='id'||k==='type')this[k]=String(v)}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);if(this.tagName==='select'&&this.children.length===1)this.value=n.value;}}
 addEventListener(k,fn){(this.listeners[k]??=[]).push(fn)}
 focus(){document.activeElement=this}
 async trigger(k){for(const fn of this.listeners[k]||[])fn({preventDefault(){}});await new Promise(r=>setTimeout(r,10));}
 replaceChildren(){this.children=[]}
 showModal(){this.open=true}
 close(){this.open=false;for(const f of this.listeners.close||[])f({})}
 remove(){this.parent.children=this.parent.children.filter(n=>n!==this);this.isConnected=false}
}
globalThis.document={createElement:t=>new El(t),activeElement:null,body:new El('body')};globalThis.location={protocol:'chrome-extension:'};globalThis.chrome={runtime:{id:'test-mock'}};
const root=new El('section'),review={editing:false,hide:()=>true};document.body.append(root);doc=createDocument(32,24);const statuses=[];let ai;ai=mountAI({root,review,getDocument:()=>doc,getRevision:()=>1,status:(m,t)=>statuses.push([m,t]),onSettingsChange:async patch=>{Object.assign(doc.settings,patch);ai.refresh();return true;}});
const flatten=n=>[n,...n.children.flatMap(flatten)];const get=id=>flatten(document.body).find(n=>n.id===id);const mode=get('aiMode'),aspect=get('aiAspect'),key=get('aiKey');assert.equal(aspect.value,'auto');assert.equal(get('aiRegisterPolza').attributes.href,ref);assert.match(get('aiRegisterPolza').attributes.rel,/sponsored/);assert.equal(get('aiReferral').hidden,false);pass('mounted mock UI default and referral');
assert.equal(get('aiAdvanced').open,false);assert.equal(get('aiManualKey').open,false);ai.openSettings();assert.equal(get('aiAdvanced').open,true);assert.equal(get('aiManualKey').open,true);assert.equal(document.activeElement,key);key.value='test-not-a-real-key';await key.trigger('input');assert.equal(get('aiReferral').hidden,true);await get('aiShowKey').trigger('click');assert.equal(key.type,'text');await get('aiDeleteKey').trigger('click');assert.equal(get('aiReferral').hidden,false);assert.equal(key.value,'');pass('key input/show/delete and CTA visibility');
for(const [m,label] of [['sketch','Создать изображение по эскизу'],['edit','Редактировать фото'],['generate','Создать изображение']]){mode.value=m;mode.focus();await mode.trigger('change');assert.equal(get('aiPrepare').textContent,label)}pass('task action labels');
for(const ratio of AI_ASPECTS){aspect.value=ratio;aspect.focus();await aspect.trigger('change');assert.equal(doc.settings.aspect,ratio);mode.value='mask';mode.focus();await mode.trigger('change');assert.equal(aspect.value,'auto');assert.equal(aspect.disabled,true);assert.equal(doc.settings.aspect,ratio);mode.value='generate';await mode.trigger('change');assert.equal(aspect.value,ratio);assert.equal(aspect.disabled,false)}pass('all 15 manual/auto ratio round trips through mask');
aspect.value='auto';aspect.focus();await aspect.trigger('change');const prompt=get('aiPrompt');prompt.value='Test landscape';prompt.focus();await prompt.trigger('change');await get('aiManual').trigger('click');const dialog=flatten(document.body).find(n=>n.tagName==='dialog'&&n.open);assert.ok(dialog);assert.match(get('aiPreparedPrompt').value,/Пропорции: Авто/);assert.ok(flatten(dialog).some(n=>n.attributes.href===ref));dialog.close();pass('manual dialog and Auto preview');
await get('aiPrepare').trigger('click');assert.equal(document.activeElement,key);key.value='test-not-a-real-key';await key.trigger('input');await get('aiPrepare').trigger('click');assert.equal(get('aiConfirmSend').disabled,false);assert.match(get('aiPreparedPrompt').value,/Пропорции: Авто/);flatten(document.body).find(n=>n.tagName==='dialog'&&n.open).close();assert.equal(statuses.filter(s=>s[1]==='error').length,0,JSON.stringify(statuses));pass('no-key prompt and paid preview; no live POST');
await get('aiDeleteKey').trigger('click');
const callback=`https://${'a'.repeat(32)}.chromiumapp.org/polza-callback`;
globalThis.chrome.identity={getRedirectURL:()=>callback,launchWebAuthFlow:async({url})=>`${callback}?code=example&state=${new URL(url).searchParams.get('state')}`};
const json=v=>new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json'}});
globalThis.fetch=async url=>{if(url==='https://polza.ai/api/auth/token')return json({key:'pza_mock_oauth'});if(url===POLZA.catalog)return json({data:[{id:POLZA.model}]});if(url===POLZA.balance)return json({amount:'500',available:'76'});if(url===POLZA.keyInfo)return json({limit:100,limit_remaining:76,limit_reset:'daily',usage:24,usage_daily:24,usage_weekly:24,usage_monthly:24});throw Error('Unexpected endpoint');};
ai.refresh();assert.equal(get('aiOAuth').disabled,false);await get('aiOAuth').trigger('click');await new Promise(r=>setTimeout(r,30));assert.equal(key.value,'pza_mock_oauth');assert.match(get('aiBudget').textContent,/Дневной лимит: 24 ₽ \/ 100 ₽/);assert.match(get('aiBalance').textContent,/76 ₽/);assert.equal(get('aiBudgetProgress').value,24);assert.equal(get('aiSetupKey').textContent,'Polza.ai · Сегодня: 76 ₽ из 100 ₽');assert.equal(get('aiAdvanced').open,false);assert.equal(get('aiManualKey').open,false);assert.equal(get('aiReferral').hidden,true);await get('aiDeleteKey').trigger('click');assert.equal(key.value,'');assert.equal(get('aiBudgetProgress').hidden,true);assert.equal(get('aiSetupKey').textContent,'Polza.ai · подключить');pass('mounted OAuth login, compact server budget and local disconnect');
// Available spend must not be overstated when the organization balance is below the key's remainder.
let currentBalance=19,currentLimit={limit:100,limit_remaining:76,limit_reset:'daily',usage:24,usage_daily:24,usage_weekly:24,usage_monthly:24};
globalThis.fetch=async url=>{if(url===POLZA.balance)return json({amount:'500',available:String(currentBalance)});if(url===POLZA.keyInfo)return json(currentLimit);throw Error('Unexpected endpoint');};
key.value='pza_mock_budget';await key.trigger('input');assert.match(get('aiSetupKey').textContent,/бюджет не проверен/);await get('aiRefreshBudget').trigger('click');assert.equal(get('aiSetupKey').textContent,'Polza.ai · Доступно: 19 ₽');
currentBalance=500;currentLimit={...currentLimit,limit:null,limit_remaining:null,limit_reset:null};await get('aiRefreshBudget').trigger('click');assert.equal(get('aiSetupKey').textContent,'Polza.ai · Доступно: 500 ₽');assert.equal(get('aiBudgetProgress').hidden,true);
globalThis.fetch=async url=>url===POLZA.balance?json({amount:'500',available:'500'}):new Response('{}',{status:500});await get('aiRefreshBudget').trigger('click');assert.match(get('aiSetupKey').textContent,/бюджет не проверен/);await get('aiDeleteKey').trigger('click');pass('compact budget: lower balance, no limit, missing limit, disconnect');
console.log('TOTAL',count,'PASS');
