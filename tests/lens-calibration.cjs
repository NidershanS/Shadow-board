// Analytic paper fixture and independent 40 mm gauge at two image radii.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../outputs/index.html'),'utf8');
const ctx=vm.createContext({});
for(const [first,last] of [['function fitLine','function intersectLines'],['function lensPoint','async function warpPaper']]){
  vm.runInContext(html.slice(html.indexOf(first),html.indexOf(last)),ctx);
}
const w=1200,h=1000,quad=[{x:120,y:100},{x:1080,y:100},{x:1080,y:900},{x:120,y:900}];
for(const k of [-.04,0,.02,.05]){
  const distort=p=>ctx.lensPoint(p,w,h,k,true);
  const edges=quad.flatMap((p,i)=>Array.from({length:101},(_,j)=>{
    const b=quad[(i+1)%4],t=j/100;
    return distort({x:p.x+t*(b.x-p.x),y:p.y+t*(b.y-p.y)});
  }));
  const fitted=ctx.estimatePaperLens(edges,quad.map(distort),w,h);
  assert.ok(Math.abs(k-fitted)<.0011);
  for(const x of [580,130]){
    const p=ctx.lensPoint(distort({x,y:x===580?500:200}),w,h,fitted);
    const q=ctx.lensPoint(distort({x:x+160,y:x===580?500:200}),w,h,fitted);
    assert.ok(Math.abs(Math.hypot(q.x-p.x,q.y-p.y)/4-40)<.01);
  }
}
console.log('Synthetic lens calibration passed');
