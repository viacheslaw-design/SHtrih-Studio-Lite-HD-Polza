"""Real editor DOM/CSS/Canvas, with a synthetic photo and no provider requests.
Test-only hooks inject a document and capture downloaded bytes; no production hooks.
"""
from pathlib import Path
import re, shutil, sys, io, hashlib
from PIL import Image
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
sources={f.name:f.read_text() for f in root.glob('*.js')}
sources['editor.js']=sources['editor.js'].replace('export function download(blob,name) {','export function download(blob,name) {if(window.canvasFixtureDownloads){window.canvasFixtureDownloads.push({blob,name});return;}')
sources['editor.js'] += '''
window.canvasFixtureDownloads=[];
window.canvasFixture = {
  load({mask=false,locked=false,multi=false}={}) {
    const d=C.createDocument(1644,919,'Canvas fixture'),l=d.layers[0];
    const raster=C.makeCanvas(1440,1080),ctx=raster.getContext('2d');
    ctx.fillStyle='#3184bb';ctx.fillRect(0,0,1440,1080);ctx.fillStyle='#e5b65b';ctx.fillRect(0,700,1440,380);
    ctx.fillStyle='#d95b50';ctx.fillRect(1150,180,230,450);ctx.fillStyle='#3d805d';ctx.fillRect(60,180,230,450);
    Object.assign(l,{name:'Photo fixture',width:1440,height:1080,raster,x:881,y:459.5,scale:.77942911,locked});
    if(mask){l.mask=new Uint8Array(d.width*d.height);l.mask[100*d.width+100]=200;}
    if(multi){const extra=C.createLayer(50,50,'Other');extra.raster=C.makeCanvas(50,50);extra.raster.getContext('2d').fillRect(0,0,50,50);d.layers.push(extra);}
    doc=d;revision++;history.clear();selection=null;workspaceMode='editing';documentOrigin='edited';draftAllowed=false;changed();fitView();window.fixtureRaster=raster;
  },
  state(){const l=active();return {width:doc.width,height:doc.height,x:l.x,y:l.y,scale:l.scale,locked:l.locked,mask:l.mask?.[100*1644+100],sameRaster:l.raster===window.fixtureRaster,revision};},
  async projectRoundTrip(version){
    const base=C.createDocument(64,48),l=base.layers[0];l.raster=C.makeCanvas(64,48);l.raster.getContext('2d').fillStyle='#ff3300';l.raster.getContext('2d').fillRect(0,0,64,48);
    const plan=await applyCanvasResize(base,40,50,{mode:'fit'}),saved=await encodeProject(plan.next,{version}),restored=await decodeProject(saved),r=restored.layers[0];
    return {w:restored.width,h:restored.height,rw:r.width,rh:r.height,x:r.x,scale:r.scale,rgba:Array.from(r.raster.getContext('2d').getImageData(1,1,1,1).data)};
  },
  async pixels(){const c=await C.renderComposite(doc),ctx=c.getContext('2d');return {w:c.width,h:c.height,top:Array.from(ctx.getImageData(Math.floor(c.width/2),0,1,1).data),mid:Array.from(ctx.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data)};}
};
'''
html=re.sub(r'<script\b[^>]*>.*?</script>','',(root/'editor.html').read_text(),flags=re.S)
html=re.sub(r'<link\b[^>]*>','',html)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'],timeout=10000)
    page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html)
    page.expose_function("testDigest",lambda values:list(hashlib.sha256(bytes(values)).digest()))
    page.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(algorithm,buffer)=>new Uint8Array(await window.testDigest(Array.from(new Uint8Array(buffer)))).buffer}})")
    for f in ['editor.css','ai.css','ui-scale.css']:page.add_style_tag(content=(root/f).read_text())
    page.evaluate('''async sources=>{const urls={};function module(name){if(urls[name])return urls[name];const js=sources[name].replace(/(from\\s+['"])(\\.\\/[^'"]+)(['"])/g,(_,a,b,c)=>a+module(b.slice(2))+c);return urls[name]=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));}await import(module('editor.js'));}''',sources)
    state=lambda:page.evaluate('canvasFixture.state()')
    def load(opts='{}'):page.evaluate(f'canvasFixture.load({opts})')
    def ready():page.wait_for_function('!document.querySelector("#canvasSubmit").disabled',timeout=5000)
    def open_resize(w=1000,h=919):
        page.locator('#canvasBtn').click();page.locator('#canvasWidth').fill(str(w));page.locator('#canvasHeight').fill(str(h))
    def close_dialog():page.locator('#canvasDialog [data-close="canvasDialog"]').click()
    def choose(mode):page.locator('#canvasPlacement').select_option(mode);ready()
    def apply():page.locator('#canvasSubmit').click();page.wait_for_function('!document.querySelector("#canvasDialog").open && document.querySelector("#busyIndicator").hidden');
    load();old=state();open_resize();assert page.locator('#canvasPlacement').input_value()=='fit';ready();assert not page.locator('#canvasResizeWarning').is_visible();assert state()==old
    assert page.locator('#canvasAfter').evaluate('(c)=>c.getContext("2d").getImageData(c.width>>1,c.height>>1,1,1).data[3]')==255
    if len(sys.argv)>1:page.screenshot(path=sys.argv[1])
    apply();s=state();assert s['width']==1000 and abs(s['x']-500)<1e-6 and abs(s['scale']-1000/1440)<1e-6 and s['sameRaster'];px=page.evaluate('canvasFixture.pixels()');assert px['top'][3]==0 and px['mid'][3]==255;print('PASS fit default, real preview, non-destructive geometry and composition',flush=True)
    page.locator('#exportBtn').click();page.locator('#exportSubmit').click();page.wait_for_function('canvasFixtureDownloads.length===1');data=page.evaluate('async()=>Array.from(new Uint8Array(await canvasFixtureDownloads[0].blob.arrayBuffer()))');im=Image.open(io.BytesIO(bytes(data))).convert('RGBA');assert im.size==(1000,919) and im.getpixel((500,0))[3]==0 and im.getpixel((500,459))[3]==255;print('PASS actual exported PNG dimensions and alpha (download captured)',flush=True)
    page.locator('#undoBtn').click();assert state()['width']==1644 and state()['x']==881;page.locator('#redoBtn').click();assert state()['width']==1000;print('PASS undo and redo',flush=True)
    load();open_resize();choose('preserve');assert page.locator('#canvasAnchorWrap').is_visible();assert page.locator('#canvasResizeWarning').is_visible();page.locator('input[name=canvasAnchor][value=mc]').check();ready();assert state()['x']==881;apply();assert state()['x']==559 and state()['scale']==old['scale'];print('PASS anchors, crop warning and applied translation',flush=True)
    page.locator('#exportBtn').click();assert page.locator('#exportCropWarning').is_visible();assert 'обрезкой' in page.locator('#exportSubmit').inner_text();page.locator('#exportDialog [data-close=exportDialog]').click();print('PASS export clipping warning',flush=True)
    load();open_resize();choose('fill');assert page.locator('#canvasResizeWarning').is_visible();apply();px=page.evaluate('canvasFixture.pixels()');assert px['top'][3]==255 and abs(state()['scale']-919/1080)<1e-6;print('PASS fill covers composition',flush=True)
    load();open_resize();choose('scale');apply();assert abs(state()['x']-881*1000/1644)<1e-6;print('PASS legacy scale composition',flush=True)
    load();open_resize();choose('center');apply();assert state()['x']==500 and state()['scale']==old['scale'];print('PASS center content without rescaling',flush=True)
    load('{mask:true}');open_resize();page.locator('#canvasPlacement').select_option('fit');page.wait_for_function('document.querySelector("#canvasResizeWarning").dataset.error==="true"');assert page.locator('#canvasSubmit').is_disabled();assert state()['mask']==200;close_dialog();print('PASS mask safety in preview',flush=True)
    load('{locked:true}');open_resize();assert page.locator('#canvasPlacement option[value=fit]').evaluate('(o)=>o.disabled'),(state(),page.locator('#canvasPlacement').evaluate('(s)=>Array.from(s.options).map(o=>[o.value,o.disabled])'));page.locator('#canvasPlacement').select_option('scale');page.wait_for_function('document.querySelector("#canvasResizeWarning").dataset.error==="true"');assert page.locator('#canvasSubmit').is_disabled();close_dialog();print('PASS locked layer protection',flush=True)
    load();open_resize();page.locator('#canvasWidth').fill('800');page.locator('#canvasWidth').fill('1200');ready();assert '1200' in page.locator('#canvasAfterLabel').inner_text();close_dialog();assert state()['width']==1644;print('PASS latest preview and cancel',flush=True)
    load('{multi:true}');open_resize();assert page.locator('#canvasPlacement').input_value()=='scale';ready();close_dialog();print('PASS multi-layer default',flush=True)
    load();page.set_viewport_size({'width':390,'height':844});open_resize();ready();assert page.locator('#canvasDialog').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2');close_dialog();print('PASS narrow dialog, no horizontal overflow',flush=True)
    for version in [1,2]:
        r=page.evaluate(f'canvasFixture.projectRoundTrip({version})');assert r=={'w':40,'h':50,'rw':64,'rh':48,'x':20,'scale':.625,'rgba':[255,51,0,255]},r
    print('PASS real raster project round trip V1 and V2',flush=True)
    assert not errors,errors
    b.close()
