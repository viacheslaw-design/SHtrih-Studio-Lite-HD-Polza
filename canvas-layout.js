/* Non-destructive canvas geometry: shared by preview, application and export. */
import {checkDimensions, cloneDocument, matrixValues, assertMaskTransformSafe, transformMaskSafe, validateDocument, LIMITS, renderReference, makeCanvas} from './core.js';

export const CANVAS_MODES = Object.freeze(['preserve','center','scale','fit','fill']);
export const ANCHORS = Object.freeze({tl:[0,0],tc:[.5,0],tr:[1,0],ml:[0,.5],mc:[.5,.5],mr:[1,.5],bl:[0,1],bc:[.5,1],br:[1,1]});
const visibleRaster = l => l.visible && l.raster && l.opacity > 0;
const near = (a,b) => Math.abs(a-b) < 1e-8;
const snap = n => near(n,Math.round(n)) ? Math.round(n) : n;
const trig = l => {const a=(l.rotation%360)*Math.PI/180;return [Math.abs(snap(Math.cos(a))),Math.abs(snap(Math.sin(a)))];};
export function layerBounds(layer){
  const [c,s]=trig(layer),w=(layer.width*c+layer.height*s)*layer.scale,h=(layer.width*s+layer.height*c)*layer.scale;
  return {left:layer.x-w/2,right:layer.x+w/2,top:layer.y-h/2,bottom:layer.y+h/2};
}
export function outsideCanvas(doc){
  return doc.layers.filter(visibleRaster).filter(l=>{const b=layerBounds(l);return b.left < -1e-7 || b.top < -1e-7 || b.right > doc.width+1e-7 || b.bottom > doc.height+1e-7;});
}
export function activePhotoAvailable(doc){const l=doc.layers.find(l=>l.id===doc.activeId);return !!(l && visibleRaster(l) && !l.locked);}
export function defaultCanvasMode(doc){return doc.layers.length===1 && activePhotoAvailable(doc) && !doc.layers[0].mask ? 'fit' : doc.layers.some(l=>l.locked||l.mask) || !doc.layers.some(visibleRaster) ? 'preserve' : 'scale';}
export function photoPlacement(layer,width,height,mode='fit'){
  const [c,s]=trig(layer);
  // Fit the rotated rectangle, or cover every corner of the destination in
  // the photo's local axes. Reflection and rotation remain intact.
  const scale=mode==='fill'?Math.max((width*c+height*s)/layer.width,(width*s+height*c)/layer.height):Math.min(width/(layer.width*c+layer.height*s),height/(layer.width*s+layer.height*c));
  return {x:width/2,y:height/2,scale};
}
function deltaFor(old,placed){
  const factor=placed.scale/old.scale;
  return {a:factor,b:0,c:0,d:factor,e:snap(placed.x-old.x*factor),f:snap(placed.y-old.y*factor)};
}
export function planCanvasResize(doc,width,height,{mode='preserve',anchor='tl',crop=null}={}){
  checkDimensions(width,height);
  if(!CANVAS_MODES.includes(mode)||!Object.hasOwn(ANCHORS,anchor))throw new Error('Неизвестный режим размещения.');
  if(width*height*doc.layers.filter(l=>l.mask).length>LIMITS.maskPixels)throw new Error('Новый размер превысит общий бюджет масок. Очистите ненужные маски.');
  if(['fit','fill'].includes(mode)&&!activePhotoAvailable(doc))throw new Error('Выберите видимый незаблокированный слой с изображением.');
  const next=cloneDocument(doc);next.width=width;next.height=height;
  let factor=1,dx=0,dy=0;
  if(crop){dx=-crop.x;dy=-crop.y;}
  else if(mode==='preserve'){const [ax,ay]=ANCHORS[anchor];dx=(width-doc.width)*ax;dy=(height-doc.height)*ay;}
  else if(mode==='scale'){factor=Math.min(width/doc.width,height/doc.height);dx=(width-doc.width*factor)/2;dy=(height-doc.height*factor)/2;}
  else if(mode==='center'){
    const bounds=doc.layers.filter(visibleRaster).map(layerBounds);
    if(bounds.length){dx=width/2-(Math.min(...bounds.map(b=>b.left))+Math.max(...bounds.map(b=>b.right)))/2;dy=height/2-(Math.min(...bounds.map(b=>b.top))+Math.max(...bounds.map(b=>b.bottom)))/2;}
    else {dx=(width-doc.width)/2;dy=(height-doc.height)/2;}
  }
  const changes=next.layers.map((l,i)=>{
    const old=doc.layers[i];
    if(['fit','fill'].includes(mode)&&!crop){if(l.id===doc.activeId)Object.assign(l,photoPlacement(l,width,height,mode));}
    else {l.x=snap(old.x*factor+dx);l.y=snap(old.y*factor+dy);l.scale=old.scale*factor;}
    // Avoid tiny floating noise on unchanged geometry, including locked layers.
    for(const k of ['x','y','scale'])if(Math.abs(l[k]-old[k])<1e-12)l[k]=old[k];
    if(!Number.isFinite(l.x)||!Number.isFinite(l.y)||Math.abs(l.x)>1e7||Math.abs(l.y)>1e7||!Number.isFinite(l.scale)||l.scale<1e-6||l.scale>1e4)throw new Error('Размещение выходит за допустимые пределы.');
    const moved=l.x!==old.x||l.y!==old.y||l.scale!==old.scale;
    if(moved&&old.locked)throw new Error(`Слой «${old.name}» заблокирован. Снимите замок или выберите режим без его перемещения.`);
    const matrix=deltaFor(old,l),maskChanged=!!old.mask&&(moved||width!==doc.width||height!==doc.height);
    return {matrix,maskChanged};
  });
  return {next,changes,clipped:outsideCanvas(next),changed:width!==doc.width||height!==doc.height||next.layers.some((l,i)=>l.x!==doc.layers[i].x||l.y!==doc.layers[i].y||l.scale!==doc.layers[i].scale)};
}
export function checkCanvasMasks(doc,plan){
  plan.changes.forEach((c,i)=>{if(c.maskChanged)assertMaskTransformSafe(doc.layers[i].mask,doc.width,doc.height,c.matrix,plan.next.width,plan.next.height);});
}
export async function applyCanvasResize(doc,width,height,options={},signal){
  const plan=planCanvasResize(doc,width,height,options);checkCanvasMasks(doc,plan);
  for(let i=0;i<plan.changes.length;i++){
    signal?.throwIfAborted();const c=plan.changes[i];
    if(c.maskChanged)plan.next.layers[i].mask=await transformMaskSafe(doc.layers[i].mask,doc.width,doc.height,c.matrix,width,height);
  }
  signal?.throwIfAborted();validateDocument(plan.next);return plan;
}
// Bounded output: draw source rasters directly, including portions that were
// outside the old canvas. No full-resolution temporary composite is needed.
export async function renderCanvasPreview(doc,maxWidth=320,maxHeight=165,isCurrent=()=>true){
  const scale=Math.min(maxWidth/doc.width,maxHeight/doc.height,1),width=Math.max(1,Math.round(doc.width*scale)),height=Math.max(1,Math.round(doc.height*scale));
  const canvas=makeCanvas(width,height),ctx=canvas.getContext('2d');
  try{
    for(const l of doc.layers){
      if(!isCurrent())return null;
      if(!visibleRaster(l))continue;
      const raster=await renderReference(l);if(!isCurrent())return null;
      const m=matrixValues(l),sx=width/doc.width,sy=height/doc.height;
      ctx.save();ctx.setTransform(m.a*sx,m.b*sy,m.c*sx,m.d*sy,m.e*sx,m.f*sy);ctx.globalAlpha=l.opacity;ctx.globalCompositeOperation=l.blend;ctx.imageSmoothingQuality='high';ctx.drawImage(raster,0,0);ctx.restore();
    }
    if(!isCurrent())return null;
    return canvas;
  }catch(e){canvas.width=canvas.height=1;throw e;}
}
