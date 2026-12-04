const fs=require('fs');const {chromium}=require('playwright');const path=require('path');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true});const p=await b.newPage();await p.goto('file:///'+path.resolve(__dirname,'../outputs/index.html').replaceAll('\\','/'));
const results=await p.evaluate(()=>{
 const out=[];
 // Enclosed handle openings must not change the exterior. The open slot must survive.
 for (const holes of [1, 2]) {
   const w = 96, h = 128;
   const solid = new Uint8Array(w * h);
   for (let y = 8; y < 120; y++) for (let x = 8; x < 88; x++) {
     if (y >= 38 || x < 42 || x > 53) solid[y * w + x] = 1;
   }
   const pierced = solid.slice();
   for (let k = 0; k < holes; k++) for (let y = 65; y < 104; y++) {
     const left = 16 + 42 * k;
     pierced.fill(0, y * w + left, y * w + left + 20);
   }
   for (const interpolate of [false, true]) {
     const trace = mask => traceMask(interpolate ? blurMask(mask,w,h) : mask,w,h,interpolate);
     const ring = trace(pierced);
     if (JSON.stringify(ring) !== JSON.stringify(trace(solid))) throw Error('Handle opening changed exterior');
     if (!ring.some(p => p.x > 43 && p.x < 52 && p.y > 36 && p.y < 39)) throw Error('Jaw slot lost');
   }
 }
 for(const type of ['plain','shadow','hard-shadow','two','hole','fragment','pale','pale-tip']) {
 const c=document.createElement('canvas');c.width=1050;c.height=1485;const g=c.getContext('2d');g.fillStyle='rgb(225,228,230)';g.fillRect(0,0,c.width,c.height);
 if(type==='shadow'||type==='hard-shadow') {if(type==='shadow')g.filter='blur(15px)';const a=g.createLinearGradient(400,0,490,0);a.addColorStop(0,'rgb(145,148,150)');a.addColorStop(1,'rgb(225,228,230)');g.fillStyle=a;g.fillRect(400,300,90,500);g.filter="none";}
 g.fillStyle=type==='pale'?'rgb(198,201,203)':'#303030';g.fillRect(200,300,200,500);
 if(type==='pale-tip'){g.fillStyle='rgb(198,201,203)';g.beginPath();g.moveTo(285,798);g.lineTo(315,798);g.lineTo(300,990);g.closePath();g.fill();}
 if(type==='two'){g.fillStyle='#303030';g.fillRect(600,300,150,300);}
 if(type==='hole'){g.fillStyle='rgb(225,228,230)';g.fillRect(250,400,100,300);}
 if(type==='fragment'){g.fillStyle='#303030';g.fillRect(700,1000,20,20);}
 const parts=segmentTools(c,7);const boxes=parts.map(x=>maskBBoxMm(x.mask,x.w,x.h));
 if(parts.length!==(type==='two'?2:1)) throw Error(type+' count '+parts.length);
 if(type==='hole'&&!parts[0].mask[500*1050+300]) throw Error('hole unfilled');
 if(type.includes('shadow') && Math.abs(boxes[0].w-40)>1.5) throw Error('cast shadow affected tool width '+boxes[0].w);
 if(type==='pale-tip' && boxes[0].h<136) throw Error('pale tip cut short '+boxes[0].h);
 out.push({type,boxes,shadowExcessMm:type.includes('shadow')?boxes[0].w-40:undefined});
 }
 return out;
});console.log(JSON.stringify(results,null,2));await b.close();})();
