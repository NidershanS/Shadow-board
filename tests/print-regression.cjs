// Run with Playwright available in NODE_PATH; the app itself needs no build.
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});try{const page=await browser.newPage();await page.goto('file:///'+path.resolve(__dirname,'../outputs/index.html').replaceAll('\\','/'));
const result=await page.evaluate(()=>{
 const cut=[{points:[{x:20,y:30},{x:50,y:30},{x:50,y:100},{x:20,y:100},{x:20,y:30}],depth:15}];
 const stl=makePrintableShellStl(cut,{w:200,h:160},{thickness:18,wall:2,pitch:2,chamfer:.3});
 if(!stl.manifold.passed || !stl.orientation.passed)throw Error('Valid board rejected');
 const corrupt=stl.content.slice(0,stl.content.byteLength-50);new DataView(corrupt).setUint32(80,new DataView(corrupt).getUint32(80,true)-1,true);
 if(meshAudit(corrupt).passed)throw Error('Open mesh accepted');
 const flipped=stl.content.slice(0),v=new DataView(flipped);const base=84+12;const a=[0,1,2].map(k=>[0,1,2].map(c=>v.getFloat32(base+k*12+c*4,true)));for(let c=0;c<3;c++){v.setFloat32(base+12+c*4,a[2][c],true);v.setFloat32(base+24+c*4,a[1][c],true);}
 if(meshAudit(flipped).passed)throw Error('Bad winding accepted');
 const drawer={w:200,h:160};
 const shell=shellGeometry.build(cut,drawer,{thickness:18,wall:2});
 const mirrored=makeBinaryStl(readStlTriangles(stl.content).map(t=>t.map(p=>({...p,x:drawer.w-p.x}))),'mirrored');
 let rejected=false;
 try { checkTopOpenings(mirrored,shell.outline,shell.voids,drawer,'mirrored'); }
 catch { rejected=true; }
 if(!rejected)throw Error('Mirrored opening accepted');
 const tris=readStlTriangles(stl.content);
 function sampleZ(x,y) {
   return tris.flatMap(([a,b,c])=>{
     const ux=b.x-a.x, uy=b.y-a.y, vx=c.x-a.x, vy=c.y-a.y;
     const det=ux*vy-uy*vx;
     if (Math.abs(det)<1e-8) return [];
     const u=((x-a.x)*vy-(y-a.y)*vx)/det, v=(ux*(y-a.y)-uy*(x-a.x))/det;
     if (u<0||v<0||u+v>1) return [];
     return [+(a.z+u*(b.z-a.z)+v*(c.z-a.z)).toFixed(4)];
   }).sort((a,b)=>a-b);
 }
 for(const [x,y,expected] of [[35.3,94.2,[]],[100.3,40.2,[0,2.5]],[80.3,35.2,[0,18]],[1.3,35.2,[0,18]],[20.4,94.2,[]]]) {
   if(JSON.stringify(sampleZ(drawer.w-x,y))!==JSON.stringify(expected))throw Error('Unexpected cross section at '+x+','+y+': '+sampleZ(drawer.w-x,y));
 }
 const noRibs=makePrintableShellStl(cut,drawer,{thickness:18,wall:2,ribs:false});
 if(!(noRibs.volume<stl.volume))throw Error('Rib toggle failed');
 const squareCut=shellGeometry.roundOpening(cut[0].points,2);
 if(Math.abs(Math.min(...squareCut.map(p=>p.x))-18)>.01 || Math.abs(Math.min(...squareCut.map(p=>p.y))-28)>.01)
   throw Error('Round clearance has incorrect axial dimensions');
 if(squareCut.some(p=>p.x<20&&p.y<30&&Math.hypot(p.x-20,p.y-30)>2.01))
   throw Error('Clearance corner is not round');
 // The float contour bridges a deep, narrow slot between the two jaws.
 const jawTrace=[[0,0],[5,0],[5,8],[5.8,8],[5.8,0],[12,0],[12,20],[0,20],[0,0]]
   .map(([x,y])=>({x:x*PROC_PX_PER_MM,y:y*PROC_PX_PER_MM}));
 const bridged=[jawTrace[0],...jawTrace.slice(5)];
 const jaw=smoothDetectionContour(bridged,.25,1.5,jawTrace);
 if(!insideContourTube(jaw,jawTrace,.30*PROC_PX_PER_MM) ||
    !insideContourTube(jawTrace,jaw,.30*PROC_PX_PER_MM) ||
    pointInPolygon({x:5.4*PROC_PX_PER_MM,y:4*PROC_PX_PER_MM},jaw))
   throw Error('Smoothing bridged the jaw slot');
 const pixelOutline=cut[0].points.map(p=>({x:p.x*PROC_PX_PER_MM,y:p.y*PROC_PX_PER_MM}));
 const cleaned=smoothDetectionContour(pixelOutline,.5,.9);
 if(!insideContourTube(cleaned,pixelOutline,.30001*PROC_PX_PER_MM) || !insideContourTube(pixelOutline,cleaned,.30001*PROC_PX_PER_MM))
   throw Error('Nominal smoothing exceeded its displacement budget');
 const opening=shellGeometry.opening(cut[0].points,[{x:20,y:60}],12);
 if(Math.min(...opening.map(p=>p.x))!==8)throw Error('Notch is not centered on the pocket edge');
 const nominal = cut[0].points;
 const {origin,...pocket} = makeRoundPocket(nominal,2);
 const tool = {...pocket,pocketPoints:pocket.points,captureOrigin:origin,capture:{points:nominal,clearance:2}};
 const anchor = {x:20-origin.x,y:60-origin.y};
 const exact = shellGeometry.roundOpening(nominal,2).map(p=>({x:p.x-origin.x,y:p.y-origin.y}));
 el.fingerInput.value=12;
 tool.defaultPulls=[anchor];
 const notched = defaultToolCurve(tool);
 const missing = shellGeometry.minus([shellGeometry.path(exact)],[shellGeometry.path(notched.points)]);
 if (shellGeometry.area(missing)>1e-7) throw Error('Notched cut trims the round offset');
 if (tool.points!==pocket.points || tool.pocketPoints!==pocket.points) throw Error('Notches leaked into the nominal contour');
 if (Math.abs(bboxPoints(notched.points).x0 - (anchor.x-12))>1e-4) throw Error('Notch radius changed after union');
 if (!makeDxf([{layer:'CUT',...notched}],drawer).includes('AcDbPolyline') ||
     !/d="M[^"]+L/.test(makeSvg([notched],drawer))) throw Error('Notched contour lost its export path');
 if(shellGeometry.dimensions({thickness:18},{depth:30}).depth!==18)throw Error('Wall depth cap failed');
 const curve=fitCutCurve(cut[0].points);
 for(let i=0;i<curve.spans.length;i++){
   const [a,b,c,d]=curve.spans[i];
   const [e,f,g]=curve.spans[(i+1)%curve.spans.length];
   for(const axis of ['x','y']){
     if(Math.abs(d[axis]-e[axis])>1e-9 ||
        Math.abs(d[axis]-c[axis]-f[axis]+e[axis])>1e-9 ||
        Math.abs(d[axis]-2*c[axis]+b[axis]-g[axis]+2*f[axis]-e[axis])>1e-9){
       throw Error('C² continuity failed at the wraparound or a knot');
     }
   }
 }
 const split=planTileExport({drawer:{w:440,h:160},ents:cut});
 if(split.jobs.length!==2 || split.jobs[0].cuts.length!==1 ||
    !split.jobs[0].keys.right.length || !split.jobs[1].keys.left.length)
   throw Error('Seam-safe cover or mating key is missing');
 let crossed=false;
 try{planTileExport({drawer:{w:440,h:160},ents:[{points:[{x:100,y:10},{x:340,y:10},{x:340,y:40},{x:100,y:40}]}]});}
 catch{crossed=true;}
 if(!crossed)throw Error('Zero-clearance seam was permitted');
 const compat=makeDxf([{layer:'CUT',...curve}],drawer,false);
 if(!compat.includes('AcDbPolyline') || compat.includes('AcDbSpline'))throw Error('Polyline compatibility format missing');
 const nativeDxf=makeDxf([{layer:'CUT',...curve}],drawer);
 if((nativeDxf.match(/\nSPLINE\n/g)||[]).length!==1)throw Error('Expected one native DXF spline');
 if(!/d="M[^"]+C/.test(makeSvg([curve],drawer)))throw Error('SVG discarded cubic commands');
 const smoothMesh=makePrintableShellStl([{points:curve.points,depth:15}],drawer,{thickness:18,wall:2});
 if(!smoothMesh.manifold.passed || smoothMesh.orientation.iou<.999)throw Error('Smooth STL opening differs from the sampled curve');
 const label=makePrintableShellStl([],{w:70,h:50},{thickness:18,wall:2,pitch:2,labelLoops:labelLoopsFor('B1',15,15),name:'B1'});
 if(!label.manifold.passed || label.labelDropped || !label.labeled)throw Error('Label not integrated');
 return {orientation:stl.orientation,manifold:stl.manifold,openMeshBlocked:true,reversedFaceBlocked:true,mirroredPocketBlocked:true,label:{bodies:label.manifold.bodies,labeled:label.labeled}};
});console.log(JSON.stringify(result,null,2));}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
