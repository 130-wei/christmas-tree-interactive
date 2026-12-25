interface PointerControlsOptions {
  onRotate: (deltaX: number, deltaY: number) => void;
  onZoom: (delta: number) => void;
  onTap: (clientX: number, clientY: number) => void;
  onInteraction: () => void;
}

export class PointerControls {
  private pointers = new Map<number, { x: number; y: number }>();
  private previousPinch = 0;
  private moved = false;
  private abort = new AbortController();

  constructor(
    element: HTMLElement,
    private options: PointerControlsOptions,
  ) {
    const signal = this.abort.signal;
    element.addEventListener(
      "pointerdown",
      (event) => {
        element.setPointerCapture(event.pointerId);
        this.pointers.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });
        this.moved = false;
        this.previousPinch = this.pinchDistance();
        this.options.onInteraction();
      },
      { signal },
    );

    element.addEventListener(
      "pointermove",
      (event) => {
        const previous = this.pointers.get(event.pointerId);
        if (!previous) return;
        const dx = event.clientX - previous.x;
        const dy = event.clientY - previous.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) this.moved = true;
        this.pointers.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });
        if (this.pointers.size === 1) this.options.onRotate(dx, dy);
        else if (this.pointers.size >= 2) {
          const current = this.pinchDistance();
          if (this.previousPinch > 0)
            this.options.onZoom((this.previousPinch - current) * 0.025);
          this.previousPinch = current;
        }
        this.options.onInteraction();
      },
      { signal },
    );

    const finish = (event: PointerEvent) => {
      const wasSingle = this.pointers.size === 1;
      if (wasSingle && !this.moved && event.type === "pointerup")
        this.options.onTap(event.clientX, event.clientY);
      this.pointers.delete(event.pointerId);
      this.previousPinch = this.pinchDistance();
      if (element.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      this.options.onInteraction();
    };
    element.addEventListener("pointerup", finish, { signal });
    element.addEventListener("pointercancel", finish, { signal });
    element.addEventListener(
      "lostpointercapture",
      (event) => {
        this.pointers.delete(event.pointerId);
        this.previousPinch = this.pinchDistance();
      },
      { signal },
    );
    element.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        this.options.onZoom(event.deltaY * 0.008);
        this.options.onInteraction();
      },
      { passive: false, signal },
    );
  }

  private pinchDistance() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  dispose() {
    this.abort.abort();
    this.pointers.clear();
  }
}
