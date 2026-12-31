export type WalkPoint = { x: number; y: number };
type Edge = { to: number; cost: number };
type Item = { node: number; cost: number; rank: number };

/** Real movement cost rather than number of graph edges. A long free fall must not beat a walk. */
export function journeyEffort(a: WalkPoint, b: WalkPoint, walking: boolean) {
  const dx = Math.abs(b.x - a.x), dy = b.y - a.y;
  if (walking) return dx + Math.abs(dy) * .35 + 1;
  const fall = Math.max(0, dy - 40), rise = Math.max(0, -dy - 6);
  const tallLift=Math.max(0,-dy-40);
  return Math.hypot(dx,dy)+32+rise*2.4+fall*2.8+fall*fall/48+tallLift*tallLift*8;
}

/** A deterministic min-heap. Only actual reachable stances supplied by the physical navigator enter it. */
export function leastEffortPath(count: number, start: number, end: (node: number) => boolean,
  edges: (node: number) => Iterable<Edge>, heuristic: (node: number) => number = () => 0): number[] {
  if (start < 0 || start >= count) return [];
  const best = new Float64Array(count).fill(Infinity), previous = new Int32Array(count).fill(-1);
  const heap: Item[] = [];
  const less = (a: Item, b: Item) => a.rank < b.rank || a.rank === b.rank && a.node < b.node;
  function push(q: Item) {
    let i = heap.length;
    heap.push(q);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(q, heap[p])) break;
      heap[i] = heap[p]; i = p;
    }
    heap[i] = q;
  }
  function pop() {
    const result = heap[0], tail = heap.pop()!;
    if (!heap.length) return result;
    let i = 0;
    while (i * 2 + 1 < heap.length) {
      let j = i * 2 + 1;
      if (j + 1 < heap.length && less(heap[j + 1], heap[j])) j++;
      if (!less(heap[j], tail)) break;
      heap[i] = heap[j]; i = j;
    }
    heap[i] = tail;
    return result;
  }
  best[start] = 0; push({ node: start, cost: 0, rank: heuristic(start) });
  while (heap.length) {
    const { node, cost } = pop();
    if (cost !== best[node]) continue;
    if (end(node)) {
      const path: number[] = [];
      for (let k = node; k >= 0; k = previous[k]) path.push(k);
      return path.reverse();
    }
    for (const { to, cost: step } of edges(node)) {
      if (cost + step >= best[to]) continue;
      best[to] = cost + step; previous[to] = node;
      push({ node: to, cost: best[to], rank: best[to] + heuristic(to) });
    }
  }
  return [];
}

export type CoreRect = WalkPoint & { width:number;height:number };
/** The authored landmark is an actual destination, not a decorative rectangle beside the main walk. */
export function insideLandmark(p:WalkPoint,r:CoreRect,margin=.16){
  return p.x>=r.x+r.width*margin&&p.x<=r.x+r.width*(1-margin)&&
    p.y>=r.y+r.height*margin&&p.y<=r.y+r.height*(1-margin);
}
export function landmarkJourney(positions:readonly WalkPoint[],start:number,end:(i:number)=>boolean,
  edges:(i:number)=>Iterable<Edge>,rect:CoreRect,prefix:readonly number[],heuristic:(i:number)=>number){
  const n=positions.length,past=new Set(prefix.slice(0,-1));
  // One state-expanded search minimizes the whole route, not the trip to a greedy landmark waypoint.
  for(const margin of [.27,.20,.12,.06]){
    const inside=(i:number)=>insideLandmark(positions[i],rect,margin);
    function* advance(state:number){
      const i=state%n,visited=state>=n;
      for(const e of edges(i))yield {to:e.to+(visited||inside(e.to)?n:0),
        cost:e.cost+(past.has(e.to)?180:0)};
    }
    const found=leastEffortPath(n*2,start+(inside(start)?n:0),i=>i>=n&&end(i%n),advance,i=>heuristic(i%n));
    if(found.length)return [...prefix.slice(0,-1),...found.map(i=>i%n)];
  }
  return [];
}

/** The generation draft may ask for the same certified route several times before a real raster edit.
 * Cache only within that navigator's lifetime; every committed geometry change constructs a new one. */
export function once<T>(compute:()=>T){
  let value:T|undefined;return ()=>value??=compute();
}
export function memoArgument<A,T>(compute:(argument:A)=>T){
  let old:A|undefined,value:T|undefined;
  return (argument:A)=>{if(old!==argument||value===undefined){old=argument;value=compute(argument);}return value;};
}
