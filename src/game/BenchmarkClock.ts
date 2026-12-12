// A backgrounded tab is not a slow GPU sample. Abort instead of waiting indefinitely.
export function presentation(signal?: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted || document.hidden) {
      reject(new Error('基准中断：已取消或页面不可见。')); return;
    }
    const stop = () => {
      clean(); reject(new Error('基准中断：页面不可见、已取消或未收到动画帧。'));
    };
    const hidden = () => { if (document.hidden) stop(); };
    const timer = window.setTimeout(stop, 15000);
    const frame = requestAnimationFrame(() => { clean(); resolve(performance.now()); });
    function clean() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      document.removeEventListener('visibilitychange', hidden);
    }
    signal?.addEventListener('abort', stop, { once: true });
    document.addEventListener('visibilitychange', hidden);
  });
}
