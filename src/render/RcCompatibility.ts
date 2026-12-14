// Set only after an actual failure, never from a renderer/vendor string. A recovered main or new
// benchmark context on this page must not repeatedly submit work that already crashed the driver.
let quarantined = false;
export function disableRcAfterFailure() { quarantined=true; }
export function rcRecoveryBlock() { return quarantined?'RC 异常后已切换应急光照':null; }

/** A first submission may fail before the browser exposes the lost flag/event. */
export class RcSubmissionError extends Error {
  constructor(readonly glCode: number) {
    super('RC 首帧提交失败：0x'+glCode.toString(16));
  }
}

/** A resize can arrive before the GPU process publishes a first-draw loss. */
export class RcRecoveryDelay {
  private frame = 0;
  wait(rebuild: () => void) {
    this.cancel();
    this.frame = requestAnimationFrame(() => {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        rebuild();
      });
    });
  }
  cancel() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
