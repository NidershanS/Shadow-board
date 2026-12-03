function createInvertedShellGeometry() {
  const units = 100000;
  const C = ClipperLib;
  const rectangle = (x0, y0, x1, y1) => [
    {x:x0,y:y0}, {x:x1,y:y0}, {x:x1,y:y1}, {x:x0,y:y1}
  ];
  const mm = p => ({x:p.X / units, y:p.Y / units});
  function path(points) {
    const ring = points.map(p => ({X:Math.round(p.x * units), Y:Math.round(p.y * units)}));
    return C.Clipper.Orientation(ring) ? ring : ring.reverse();
  }
  function boolean(kind, subject, clip = []) {
    if (!subject.length) return [];
    const engine = new C.Clipper();
    engine.AddPaths(subject, C.PolyType.ptSubject, true);
    if (clip.length) engine.AddPaths(clip, C.PolyType.ptClip, true);
    const tree = new C.PolyTree();
    engine.Execute(kind, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return C.JS.PolyTreeToExPolygons(tree).map(p => [p.outer, ...p.holes]);
  }
  const union = paths => boolean(C.ClipType.ctUnion, paths).flat();
  const minus = (a,b) => boolean(C.ClipType.ctDifference, a,b).flat();
  const intersect = (a,b) => boolean(C.ClipType.ctIntersection, a,b).flat();
  const area = paths => paths.reduce((sum,p) => sum+C.Clipper.Area(p),0) / units**2;
  function offset(paths, delta) {
    const offsetter = new C.ClipperOffset(2, 0.03 * units);
    offsetter.AddPaths(paths, C.JoinType.jtRound, C.EndType.etClosedPolygon);
    const out = new C.Paths();
    offsetter.Execute(out, delta * units);
    return C.Clipper.CleanPolygons(out, .018 * units).filter(p => p.length >= 3);
  }
  function roundOpening(points, clearance) {
    if (clearance===0) return points;
    const offsetter = new C.ClipperOffset(2, Math.min(.006,clearance/20)*units);
    offsetter.AddPath(path(points),C.JoinType.jtRound,C.EndType.etClosedPolygon);
    const rings = new C.Paths();
    offsetter.Execute(rings, clearance*units);
    const outer = rings.filter(C.Clipper.Orientation);
    if (outer.length!==1) throw Error("Round clearance did not produce one outline.");
    const ring = outer[0].map(mm);
    return [...ring,ring[0]];
  }
  function dimensions(settings, ent = {}) {
    const height = Number(settings.thickness) || 18;
    const plate = Number(settings.plate) || 2.5;
    const depth = Math.min(height, Math.max(plate, Number(ent.depth) || 15));
    return {height, plate, depth};
  }
  function opening(points, anchors, radius, exactOffset, guard) {
    const circles = anchors.map(center => path(Array.from({length:120}, (_,i) => {
      const theta = i * Math.PI / 60;
      return {x:center.x + radius*Math.cos(theta), y:center.y + radius*Math.sin(theta)};
    })));
    const pocket = [path(points)];
    // Cover sub-micron deviations from integer-grid intersection rounding.
    if (exactOffset) pocket.push(path(roundOpening(exactOffset,.0001)));
    if (guard) pocket.push(path(guard));
    const polygons = boolean(C.ClipType.ctUnion,[...pocket, ...circles]);
    const outer = polygons.find(([ring])=>C.Clipper.PointInPolygon(pocket[0][0],ring)!==0)?.[0];
    const ring = outer ? outer.map(mm) : points;
    const clean=ring.slice();
    const winding=C.Clipper.Orientation(clean.map(p=>({X:p.x,Y:p.y}))) ? 1 : -1;
    const cross=(a,b)=>a.x*b.y-a.y*b.x;
    const diff=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
    // Removing a concave vertex expands the ring. For a short convex
    // bevel, intersect the two adjacent support lines to cover both tips.
    for(let i=0;i<clean.length && clean.length>3;) {
      const n=clean.length,j=(i+1)%n,a=clean[i],b=clean[j];
      if(Math.hypot(a.x-b.x,a.y-b.y)>=.0101) { i++; continue; }
      const prev=clean[(i+n-1)%n],next=clean[(j+1)%n];
      const u=diff(a,prev),v=diff(next,b),edge=diff(b,a);
      if(winding*cross(u,edge)<=0) clean.splice(i,1);
      else if(winding*cross(edge,v)<=0) clean.splice(j,1);
      else {
        const t=cross(edge,v)/cross(u,v);
        if(!Number.isFinite(t) || Math.abs(t)*Math.hypot(u.x,u.y)>.02) {
          // Keep a real acute tip while collapsing its tiny bevel.
          clean.splice(j,1);
        } else {
          clean[i]={x:a.x+t*u.x,y:a.y+t*u.y};
          clean.splice(j,1);
        }
      }
      i=Math.max(0,i-1);
    }
    if(guard && area(minus([path(guard)],[path(clean)]))>1e-8)
      throw Error("Short-edge cleanup violated the raw tool clearance.");
    return [...clean,clean[0]];
  }

  function build(entities, drawer, settings) {
    const {height, plate} = dimensions(settings);
    if (height <= plate) throw Error("Board height must exceed the top plate thickness.");
    const outline = [path(settings.outline || rectangle(0,0,drawer.w,drawer.h))];
    const wall = Number(settings.wall) || 2;
    const rim = minus(outline,offset(outline,-wall));
    const pockets = entities.map(ent => {
      const loop = C.Clipper.CleanPolygon(path(ent.points), .0015 * units);
      const enlarged = offset([loop],Number(settings.pocketWall) || 1.6);
      const supported = intersect(enlarged,outline);
      return {loop, supported, depth: dimensions(settings,ent).depth};
    });
    const voids = pockets.map(p => p.loop);
    const sumOpeningArea = voids.reduce((sum, loop) => sum + area([loop]), 0);
    if (sumOpeningArea - area(union(voids)) > .001 ||
        sumOpeningArea - area(intersect(voids,outline)) > .001) {
      throw Error("Print openings overlap or leave the board. Reduce the notch radius or turn off notches.");
    }

    const ribWidth = Number(settings.ribWidth) || 1.2;
    const spacing = Number(settings.ribSpacing) || 80;
    const ox = settings.ribOrigin?.x || 0;
    const oy = settings.ribOrigin?.y || 0;
    const ribPaths = [];
    if (settings.ribs !== false) {
      for (let x = Math.ceil(ox / spacing)*spacing-ox; x < drawer.w; x+=spacing) {
        if(x+ox > 0) ribPaths.push(path(rectangle(x-ribWidth/2,-1,x+ribWidth/2,drawer.h+1)));
      }
      for (let y = Math.ceil(oy / spacing)*spacing-oy; y < drawer.h; y+=spacing) {
        if(y+oy > 0) ribPaths.push(path(rectangle(-1,y-ribWidth/2,drawer.w+1,y+ribWidth/2)));
      }
    }
    const keepouts = union(pockets.flatMap(p => p.supported));
    const ribs = minus(intersect(union(ribPaths),outline),offset(keepouts,-.025));
    const keys = intersect(union((settings.keyPads || []).map(p => path(rectangle(...p)))),outline);
    const skeleton = union([...rim,...ribs,...keys]);
    // Put tile markings on the underside of the plate between structural walls.
    const originalLabels = settings.labelLoops || [];
    let labels = [];
    if (originalLabels.length) {
      const vacant = minus(outline,union([...skeleton,...keepouts]));
      const labelPoints = originalLabels.flat();
      const minX = Math.min(...labelPoints.map(p=>p.x));
      const minY = Math.min(...labelPoints.map(p=>p.y));
      for (let y=4;y<drawer.h && !labels.length;y+=8) {
        for (let x=4;x<drawer.w && !labels.length;x+=8) {
          const candidate = originalLabels.map(loop => path(loop.map(p=>({x:p.x-minX+x,y:p.y-minY+y}))));
          if (area(minus(candidate,vacant)) < 1e-8) labels = candidate;
        }
      }
    }
    const labelEnd = Math.min(height,plate+.6);
    // Every horizontal section is relieved by the same tool openings.
    const levels = [...new Set([0,plate,height,...(labels.length?[labelEnd]:[]),...pockets.map(p=>p.depth)])].sort((a,b)=>a-b);
    const triangles = [];
    function face(paths, z, upward) {
      for (const [outer,...holes] of boolean(C.ClipType.ctUnion, paths)) {
        for (const tri of triangulatePolygonWithHoles(outer.map(mm),holes.map(h=>h.map(mm)))) {
          const t = tri.map(p=>({...p,z}));
          triangles.push(upward ? t : [t[0],t[2],t[1]]);
        }
      }
    }
    function walls(paths, low, high) {
      for (const loop of paths) {
        for (let i=0;i<loop.length;i++) {
          const a=mm(loop[i]), b=mm(loop[(i+1)%loop.length]);
          addStlQuad(triangles,{...a,z:low},{...b,z:low},{...b,z:high},{...a,z:high});
        }
      }
    }

    for (let i=0;i<levels.length;i++) {
      const low=levels[i], high=levels[i+1];
      const envelope = high===undefined ? [] : low<plate ? outline : union([
        ...skeleton,
        ...pockets.filter(p=>p.depth>low).flatMap(p=>p.supported),
        ...(low<labelEnd ? labels : [])
      ]);
      if (low===0) face(minus(outline,voids),0,false);
      else {
        const ended = low === plate ? outline : union([
          ...(low===height ? skeleton : []),
          ...pockets.filter(p=>p.depth===low).flatMap(p=>p.supported),
          ...(low===labelEnd ? labels : [])
        ]);
        face(minus(minus(ended,envelope),voids),low,true);
      }
      if (high!==undefined) walls(minus(envelope,voids),low,high);
    }
    return {triangles, outline, voids, labeled: labels.length, labelDropped: originalLabels.length>0 && !labels.length};
  }
  return {build, dimensions, opening, roundOpening, boolean, path, area, minus, intersect, union, mm};
}
