/** Build-only deterministic RFC 1951 writer for authored presentation bytes.
 * One dynamic block, bounded greedy/lazy LZ77 and canonical Huffman trees.
 * Falls back to stored blocks when compression does not reduce the byte count.
 */
export function deflatePresentation(data) {
  if (!(data instanceof Uint8Array) || data.length > 262144) throw new RangeError('Invalid presentation input bytes');
  const tokens=[], literals=new Uint32Array(286), distances=new Uint32Array(30);
  const heads=new Int32Array(65536).fill(-1), previous=new Int32Array(data.length).fill(-1);
  const hash=p=>((data[p]*251+data[p+1])*251+data[p+2])&65535;
  const insert=p=>{if(p+2<data.length){const h=hash(p);previous[p]=heads[h];heads[h]=p;}};
  const match=p=>{
    let size=0,distance=0;
    if(p+2<data.length){
      const limit=Math.min(258,data.length-p);let candidate=heads[hash(p)],probes=0;
      while(candidate>=0&&p-candidate<=32768&&probes++<256){
        let n=0;while(n<limit&&data[candidate+n]===data[p+n])n++;
        if(n>size&&(n>=4||n===3&&p-candidate<=1024)){size=n;distance=p-candidate;}
        if(n===limit)break;
        candidate=previous[candidate];
      }
    }
    return [size,distance];
  };
  const lengthCode=n=>{if(n<=10)return [n+254,0,0];if(n===258)return [285,0,0];let extra=1;while(n>=(8<<extra)+3)extra++;const group=Math.floor((n-3)/(1<<extra))-4;return [261+extra*4+group,extra,n-((4+group)<<extra)-3];};
  const distanceCode=n=>{if(n<=4)return [n-1,0,0];let extra=1;while(n>=(4<<extra)+1)extra++;const group=Math.floor((n-1)/(1<<extra))-2;return [extra*2+2+group,extra,n-((2+group)<<extra)-1];};
  for(let p=0;p<data.length;){
    const [size,distance]=match(p);insert(p);
    if(size&&p+1<data.length&&match(p+1)[0]>size+1){tokens.push(data[p]);literals[data[p++]]++;continue;}
    if(size){
      const length=lengthCode(size),dist=distanceCode(distance);
      tokens.push([length,dist]);literals[length[0]]++;distances[dist[0]]++;
      for(let i=1;i<size;i++)insert(p+i);p+=size;
    }else{tokens.push(data[p]);literals[data[p++]]++;}
  }
  literals[256]++;
  const lengths=(frequencies,limit)=>{
    const result=new Uint8Array(frequencies.length),nodes=[];
    for(let symbol=0;symbol<frequencies.length;symbol++)if(frequencies[symbol])nodes.push({weight:frequencies[symbol],first:symbol,symbol});
    if(!nodes.length)return result;
    if(nodes.length===1){result[nodes[0].symbol]=1;return result;}
    const leaves=nodes.slice(),order=(a,b)=>a.weight-b.weight||a.first-b.first;
    while(nodes.length>1){nodes.sort(order);const left=nodes.shift(),right=nodes.shift();nodes.push({weight:left.weight+right.weight,first:Math.min(left.first,right.first),left,right});}
    const visit=(node,depth)=>{if(node.symbol!==undefined)result[node.symbol]=depth;else{visit(node.left,depth+1);visit(node.right,depth+1);}};
    visit(nodes[0],0);
    if(Math.max(...result)>limit){
      // Complete balanced fallback is bounded and deterministic for skewed inputs.
      leaves.sort((a,b)=>b.weight-a.weight||a.first-b.first);
      const depth=Math.ceil(Math.log2(leaves.length)),short=(1<<depth)-leaves.length;
      for(let i=0;i<leaves.length;i++)result[leaves[i].symbol]=depth-(i<short?1:0);
    }
    return result;
  };
  const codes=lengths=>{
    const counts=new Uint16Array(16),next=new Uint16Array(16),result=new Uint16Array(lengths.length);
    for(const n of lengths)if(n)counts[n]++;
    let code=0;for(let n=1;n<=15;n++){code=(code+counts[n-1])*2;next[n]=code;}
    for(let symbol=0;symbol<lengths.length;symbol++){let code=next[lengths[symbol]]++,reverse=0;for(let i=0;i<lengths[symbol];i++){reverse=reverse*2+(code&1);code>>>=1;}result[symbol]=reverse;}
    return result;
  };
  const litLengths=lengths(literals,15),distLengths=lengths(distances,15);
  let litCount=286,distCount=30;while(litCount>257&&!litLengths[litCount-1])litCount--;while(distCount>1&&!distLengths[distCount-1])distCount--;
  const sequence=[...litLengths.slice(0,litCount),...distLengths.slice(0,distCount)],runs=[],runCounts=new Uint32Array(19);
  const add=(symbol,bits=0,value=0)=>{runs.push([symbol,bits,value]);runCounts[symbol]++;};
  for(let i=0;i<sequence.length;){
    const value=sequence[i];let count=1;while(i+count<sequence.length&&sequence[i+count]===value)count++;i+=count;
    if(value===0){while(count>=11){const n=Math.min(count,138);add(18,7,n-11);count-=n;}if(count>=3){add(17,3,count-3);count=0;}while(count--)add(0);}
    else{add(value);count--;while(count>=3){const n=Math.min(count,6);add(16,2,n-3);count-=n;}while(count--)add(value);}
  }
  const runLengths=lengths(runCounts,7),order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  let runCount=19;while(runCount>4&&!runLengths[order[runCount-1]])runCount--;
  const output=[];let buffer=0,available=0;
  const bits=(value,count)=>{buffer|=value<<available;available+=count;while(available>=8){output.push(buffer&255);buffer>>>=8;available-=8;}};
  const litCodes=codes(litLengths),distCodes=codes(distLengths),runCodes=codes(runLengths);
  bits(1,1);bits(2,2);bits(litCount-257,5);bits(distCount-1,5);bits(runCount-4,4);
  for(let i=0;i<runCount;i++)bits(runLengths[order[i]],3);
  for(const [symbol,count,value] of runs){bits(runCodes[symbol],runLengths[symbol]);bits(value,count);}
  for(const token of tokens){
    if(typeof token==='number')bits(litCodes[token],litLengths[token]);
    else{const [length,distance]=token;bits(litCodes[length[0]],litLengths[length[0]]);bits(length[2],length[1]);bits(distCodes[distance[0]],distLengths[distance[0]]);bits(distance[2],distance[1]);}
  }
  bits(litCodes[256],litLengths[256]);if(available)output.push(buffer&255);
  const storedLength=data.length+Math.max(1,Math.ceil(data.length/65535))*5;
  if(output.length<storedLength)return Uint8Array.from(output);
  const stored=new Uint8Array(storedLength);let at=0;
  for(let p=0;p<data.length||p===0;p+=65535){const n=Math.min(65535,data.length-p);stored[at++]=p+n===data.length?1:0;stored[at++]=n&255;stored[at++]=n>>>8;stored[at++]=(~n)&255;stored[at++]=(~n)>>>8&255;stored.set(data.subarray(p,p+n),at);at+=n;}
  return stored;
}
