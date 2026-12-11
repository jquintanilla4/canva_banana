import { describe, expect, it, vi } from 'vitest';
import { createJobTracker } from '../jobTracker';

describe('createJobTracker', () => {
  it('records placements under the job that queued them and notifies subscribers', () => {
    const tracker = createJobTracker();
    const listener = vi.fn();
    const unsubscribe = tracker.subscribe(listener);
    const onPlaced = vi.fn();
    const observer = tracker.wrap({ onPlaced });

    observer.onJobQueued?.('job-1');
    observer.onPlaced?.({ mediaIds: ['a'], mediaType: 'image', modelLabel: 'Model' });
    observer.onPlaced?.({ mediaIds: ['b'], mediaType: 'image', modelLabel: 'Model' });

    expect(tracker.getPlacedMediaIds('job-1')).toEqual(['a', 'b']);
    expect(onPlaced).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    tracker.notify();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('ignores placements that arrive before any job is queued', () => {
    const tracker = createJobTracker();
    tracker.wrap({}).onPlaced?.({ mediaIds: ['a'], mediaType: 'image', modelLabel: 'Model' });
    expect(tracker.getPlacedMediaIds('job-1')).toEqual([]);
  });
});
