// Browser-side metrology. Tip marks are in unscaled capture-local mm with
// an outward direction (dx,dy). Review both tips on the source trace.
function measureCut(tool, cut, marks=[]) {
  const ring=resampleClosed(cut,.5).slice(0,-1);
  if(signedArea2(ring)<0) ring.reverse();
  const turns=ring.map((p,i)=>{
    const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length];
    const ux=p.x-a.x,uy=p.y-a.y,vx=b.x-p.x,vy=b.y-p.y;
    return Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy)*180/Math.PI;
  });
  const perimeter=cut.slice(1).reduce((sum,p,i)=>sum+dist(p,cut[i]),0);
  const changes=turns.filter((a,i)=>{
    const b=turns[(i+1)%turns.length];
    return Math.abs(a)>1 && Math.abs(b)>1 && a*b<0;
  }).length;
  const tips=marks.map(({x,y,dx,dy})=>{
    const length=Math.hypot(dx,dy);
    if(!length) throw Error("Jaw axis must be nonzero");
    const scale=tool.capture.measuredLength/tool.capture.shape.length || 1;
    const raw=closestPointOnContour({x,y},tool.capture.rawTrace);
    const p={x:raw.x*scale-tool.captureOrigin.x,y:raw.y*scale-tool.captureOrigin.y};
    const ux=dx/length,uy=dy/length;
    let axial=Infinity;
    for(let i=1;i<cut.length;i++){
      const a=cut[i-1],b=cut[i],vx=b.x-a.x,vy=b.y-a.y,det=ux*vy-uy*vx;
      if(Math.abs(det)<1e-12) continue;
      const t=((a.x-p.x)*vy-(a.y-p.y)*vx)/det;
      const s=((a.x-p.x)*uy-(a.y-p.y)*ux)/det;
      if(t>=0 && s>=0 && s<=1) axial=Math.min(axial,t);
    }
    return {point:p,inside:pointInPolygon(p,cut),nearestMm:Math.sqrt(closestPointOnContour(p,cut).d2),axialMm:axial};
  });
  return {inflectionsPer100:changes*100/perimeter,convexKinks:turns.filter(t=>t>25).length,
    shortSegments:cut.slice(1).filter((p,i)=>dist(p,cut[i])<.01).length,tips};
}
