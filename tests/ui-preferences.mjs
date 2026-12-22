import assert from 'node:assert/strict';
import {mountUIPreferences, normalizeUIScale, UI_SCALE_KEY, UI_SCALES, DEFAULT_UI_SCALE} from '../ui-preferences.js';
let passes=0; const pass=label=>console.log('PASS',++passes,label);
class Element {
  constructor(value=''){this.value=value;this.checked=false;this.textContent='';this.events={};}
  setAttribute(name,value){this[name]=value;}
  addEventListener(name,fn){this.events[name]=fn;}
  fire(name){this.events[name]?.();}
}
function fixture(){const controls=UI_SCALES.map(n=>new Element(String(n)));const ids=Object.fromEntries(['uiPreferencesStatus','uiScaleValue','uiScaleReset','uiPreferencesBtn'].map(id=>[id,new Element()]));const root={documentElement:{dataset:{}},getElementById:id=>ids[id],querySelectorAll:()=>controls};return {root,ids,controls};}
const map=new Map(); const store={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
Object.defineProperty(globalThis,'localStorage',{value:store,configurable:true});
let f=fixture(),opened='';let app=mountUIPreferences({root:f.root,showDialog:id=>opened=id});
assert.equal(app.scale,125);assert.equal(f.root.documentElement.dataset.uiScale,'125');assert.equal(f.ids.uiScaleValue.textContent,'125%');assert.equal(f.controls.filter(c=>c.checked).length,1);pass('fresh install default 125%');
for(const control of f.controls){control.checked=true;control.fire('change');assert.equal(app.scale,Number(control.value));assert.equal(map.get(UI_SCALE_KEY),control.value);assert.equal(f.controls.filter(c=>c.checked).length,1);assert.equal(f.ids.uiScaleValue.textContent,`${control.value}%`);}pass('four scales change immediately and persist');
f=fixture();app=mountUIPreferences({root:f.root,showDialog:id=>opened=id});assert.equal(app.scale,150);assert.ok(f.controls[3].checked);pass('reload restores last selection');
f.ids.uiPreferencesBtn.fire('click');assert.equal(opened,'uiPreferencesDialog');f.ids.uiScaleReset.fire('click');assert.equal(app.scale,DEFAULT_UI_SCALE);assert.equal(map.get(UI_SCALE_KEY),'125');pass('open settings and reset');
for(const bad of [null,undefined,'',0,'999','125.1','150%','100abc'])assert.equal(normalizeUIScale(bad),125);map.set(UI_SCALE_KEY,'bad');f=fixture();app=mountUIPreferences({root:f.root,showDialog:()=>{}});assert.equal(app.scale,125);pass('invalid preferences recover safely');
Object.defineProperty(globalThis,'localStorage',{get(){throw Error('blocked')},configurable:true});f=fixture();app=mountUIPreferences({root:f.root,showDialog:()=>{}});assert.equal(app.scale,125);f.controls[3].checked=true;f.controls[3].fire('change');assert.equal(app.scale,150);assert.match(f.ids.uiPreferencesStatus.textContent,/недоступно/);pass('blocked storage still permits session scaling');
console.log('TOTAL',passes,'PASS');
