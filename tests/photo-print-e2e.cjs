const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const repo=path.resolve(__dirname,'..'),root=repo,mode=process.argv[2]||'verification';
(async()=>{const out=path.resolve(process.env.OUTPUT_DIR||path.join(root,'work','print-'+mode));fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});const page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>console.log('PAGEERROR',e.message));
await page.goto('file:///'+path.join(repo,'outputs/index.html').replaceAll('\\','/'));
await page.addScriptTag({path:path.join(repo,'tests/cut-measurements.js')});
const marks=process.env.JAW_MARKS ? JSON.parse(fs.readFileSync(process.env.JAW_MARKS,'utf8')) : {};
await page.exposeFunction('saveDownload',(name,bytes)=>fs.writeFileSync(path.join(out,name),Buffer.from(bytes)));
await page.evaluate(()=>{download=(name,data)=>{if(typeof data==='string')return window.saveDownload(name,Array.from(new TextEncoder().encode(data)));return window.saveDownload(name,Array.from(new Uint8Array(data)));};el.drawerW.value=500;el.drawerH.value=350;});
const names=['20260629_111626.jpg','20260629_111459.jpg','20260629_111517.jpg','20260629_110314.jpg','20260629_111722.jpg','20260629_111912.jpg','WhatsApp Image 2026-06-29 at 11.30.20 AM (1).jpeg','WhatsApp Image 2026-06-29 at 11.30.20 AM.jpeg'];const labels=['Chrome slip-joint pliers','Red black long-nose pliers','INGCO combination pliers','INGCO diagonal cutters','Scissors','Centre punch','Yellow long-nose pliers','Yellow duplicate'];const photos=[];
for(let i=0;i<8;i++){const b64=fs.readFileSync(path.join(process.env.PHOTOS_DIR,names[i])).toString('base64');const r=await page.evaluate(async({b64,name,label,i})=>{const f=new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],name,{type:'image/jpeg'});state.files.push(f);const start=performance.now();const ts=await processFile(f,i);ts[0].name=label;const ms=performance.now()-start;state.tools.push(...ts);ts.forEach(t=>acceptTool(t.id));return {name,ms,tools:ts.map(t=>({width:t.width,height:t.height,corners:t.corners,confidence:t.scaleConfidence,assessment:checkCaptureContour(t),raw:t.capture?.shape}))};},{b64,name:names[i],label:labels[i],i});photos.push(r);console.log('PHOTO',i,r.tools.map(t=>[t.height,t.width]));}
await page.evaluate(async()=>{state.view='arrange';renderAll();fitView();await autoArrangeAll(); const report=validateLayout();if(!report.ready||report.placed!==8)throw Error(JSON.stringify(report));});
const measurements=await page.evaluate(({names,marks})=>{
  const tools=state.items.map(item=>{
    const tool=getTool(item.toolId);
    const cut=itemCutCurve(item).points;
    return {name:tool.name,...measureCut(tool,cut,marks[names[tool.sourceIndex]] || [])};
  });
  return {tools,meanInflections:tools.reduce((s,t)=>s+t.inflectionsPer100,0)/tools.length};
},{names,marks});
fs.writeFileSync(path.join(out,'cut-measurements.json'),JSON.stringify(measurements,null,2));
if(measurements.tools.some(t=>t.convexKinks || t.shortSegments || t.tips.some(p=>!p.inside))) throw Error('Cut geometry acceptance failed');
const project=await page.evaluate(()=>serializeProject());fs.writeFileSync(path.join(out,'project.json'),JSON.stringify(project));
await page.screenshot({path:path.join(out,'arrange-desktop.png')});
const info=await page.evaluate(async()=>{const data=buildLayoutExportData();if(data.error)throw Error(JSON.stringify(validateLayout()));window.exportData=data;await download('layout.dxf',data.dxf);await download('layout.svg',data.svg);await exportPrintableStl();await exportTiles();if(!state.exportDiagnostics?.tiles?.some(t=>t.cuts?.length))throw Error(el.toast.textContent);return {report:validateLayout(),toast:el.toast.textContent,est:typeof printEstimates==='function'?printEstimates():estimateFilamentGrams(),exportDiagnostics:state.exportDiagnostics};});
fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({photos,info},null,2));fs.writeFileSync(path.join(out,'contours.json'),JSON.stringify(await page.evaluate(()=>window.exportData)));
for(const [size,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){await page.setViewportSize(viewport);await page.evaluate(()=>{hidePreview();showView('arrange');renderAll();fitView();});await page.waitForTimeout(200);await page.screenshot({path:path.join(out,'arrange-'+size+'.png')});await page.evaluate(()=>showPreview(state.tools[4]));await page.screenshot({path:path.join(out,'review-'+size+'.png')});await page.evaluate(()=>{hidePreview();showView('export');});await page.waitForTimeout(200);await page.screenshot({path:path.join(out,'export-'+size+'.png')});}
fs.writeFileSync(path.join(out,'mesh-diagnostics.json'),JSON.stringify(info.exportDiagnostics));await browser.close();console.log(JSON.stringify({report:info.report,est:info.est,toast:info.toast}));})();
