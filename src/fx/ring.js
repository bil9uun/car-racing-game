/**
 * Upload bookkeeping for ring buffers with `capacity` slots and `itemSize * perSlot` numbers per slot.
 * Ranges accumulate until the renderer has consumed them (three empties updateRanges after an upload),
 * so nothing is lost if several updates happen between renders. Range objects are reused: no allocation.
 */
export function ringUploader(attrs, capacity, perSlot) {
  const ranges = attrs.map(() => [{ start: 0, count: 0 }, { start: 0, count: 0 }]);
  let head = 0, pending = 0; // slots written since the last upload
  // All attributes share one mesh, so they upload together: the first one tells for all.
  attrs[0].onUpload(() => { pending = 0; });
  return {
    /** Claim the next slot. */
    next() {
      const slot = head;
      head = (head + 1) % capacity;
      pending++;
      return slot;
    },
    flush() {
      if (!pending) return;
      const count = Math.min(pending, capacity), from = (head - count + capacity) % capacity;
      for (let k = 0; k < attrs.length; k++) {
        const a = attrs[k], list = a.updateRanges, stride = a.itemSize * perSlot;
        const first = ranges[k][0], second = ranges[k][1];
        list.length = 0;
        first.start = from * stride; first.count = Math.min(count, capacity - from) * stride; list.push(first);
        if (from + count > capacity) {
          second.start = 0; second.count = (from + count - capacity) * stride; list.push(second);
        }
        a.needsUpdate = true;
      }
    },
    /** Everything changed: upload the whole buffers. */
    clear() {
      head = 0; pending = capacity;
      for (const a of attrs) { a.clearUpdateRanges(); a.needsUpdate = true; }
    },
  };
}
