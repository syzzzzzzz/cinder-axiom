// Dedicated, read-only optional-asset worker. No page navigation, service-worker interception or cache mutation.
self.onmessage = async ({data}) => {
  const {id,path} = data;
  const finish = bytes => self.postMessage({id,bytes}, bytes ? [bytes] : []);
  const stem = /^tracks\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:opus|ogg|mp3)$/i.test(path);
  if (path !== 'manifest.json' && (!stem || path.length > 180)) return finish(null);
  const cap = stem ? 12*1024*1024 : 24*1024;
  const control = new AbortController(), timer = setTimeout(()=>control.abort(),12000);
  try {
    const res = await fetch('/audio/'+path,{credentials:'omit',mode:'same-origin',redirect:'error',
      referrerPolicy:'no-referrer',signal:control.signal,cache:'no-cache'});
    const mime = res.headers.get('Content-Type') || '';
    if (!res.ok || /text\/html/i.test(mime) || Number(res.headers.get('Content-Length'))>cap || !res.body)
      return finish(null);
    const reader=res.body.getReader(), parts=[];
    let size=0;
    for (;;) {
      const part=await reader.read();
      if(part.done)break;
      size+=part.value.byteLength;
      if(size>cap){await reader.cancel();return finish(null);}
      parts.push(part.value);
    }
    const bytes=new Uint8Array(size);
    let n=0;
    for(const part of parts){bytes.set(part,n);n+=part.length;}
    finish(bytes.buffer);
  } catch {finish(null);} finally {clearTimeout(timer);}
};
