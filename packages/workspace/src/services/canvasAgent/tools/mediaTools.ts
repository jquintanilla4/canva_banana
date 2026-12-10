import { Type } from 'typebox';
import type { CanvasImage } from '../../../types';
import type { FramePosition } from '../../videoFrame';
import { isLastFrameMissing } from '../canvasItems';
import type { AgentPlayback, CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle, commitPrepared } from './editTools';
import { assertKnownIds } from './paidRun';

const MAX_CLIP_SECONDS = 86_400;
const END_TOLERANCE_SECONDS = 0.05;

const roundSeconds = (seconds: number) => Math.round(seconds * 100) / 100;

const requireItem = (host: CanvasAgentHost, itemId: string): CanvasImage => {
  assertKnownIds(host, [itemId]);
  return host.getSnapshot().items.find(item => item.id === itemId) as CanvasImage;
};

const requireVideo = (host: CanvasAgentHost, itemId: string) => {
  const item = requireItem(host, itemId);
  if (item.mediaType !== 'video') throw new AgentToolError('not_a_video', 'Only a video has frames. Pass the id of a video item.');
  return item;
};

const assertInsideClip = (seconds: number, durationSeconds: number | null) => {
  if (durationSeconds !== null && seconds > durationSeconds + END_TOLERANCE_SECONDS) {
    throw new AgentToolError('past_end', `The clip is only ${roundSeconds(durationSeconds)} seconds long. Pass a time inside it.`, { durationSeconds: roundSeconds(durationSeconds) });
  }
};

const readError = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

const captureFrame = async (host: CanvasAgentHost, itemId: string, frame: FramePosition) => {
  const video = requireVideo(host, itemId);
  assertCanvasIdle(host);
  if (typeof frame === 'number') assertInsideClip(frame, host.getPlayback(itemId)?.durationSeconds ?? null);
  const captured = await host.prepareVideoFrame(itemId, frame).catch((error: unknown) => {
    throw new AgentToolError('capture_failed', `The frame could not be read: ${readError(error)}`);
  });
  const { applied, card } = await commitPrepared(host, [{ source: video, image: captured.image, asCopy: true }], 'captureFrame');
  if (applied.length === 0) throw new AgentToolError('changed_meanwhile', 'The video changed while its frame was being read, so nothing was added. Try again.');
  const thumbnail = host.getItemThumbnail(captured.image.id);
  return {
    result: {
      newItemId: captured.image.id,
      sourceId: itemId,
      atSeconds: roundSeconds(captured.atSeconds),
      next: 'The frame is a new picture beside the video. To continue the video from it, pass newItemId as firstFrameId to generate_video and describe what happens next. Do not open that prompt with "extend" or "continue": those words ask for a video instead of a picture.',
    },
    ...(card ? { card } : {}),
    images: thumbnail?.ok ? [{ type: 'image' as const, data: thumbnail.data, mimeType: thumbnail.mimeType }] : [],
  };
};

const LAST_FRAME_ERRORS = {
  nothing_to_retry: 'No last frame is missing for that video, so there is nothing to fetch again. Use action capture to save a frame of any video.',
  already_running: 'The last frame is already being fetched.',
  canvas_changed: 'Another canvas was opened before the frame arrived, so it was not added.',
} as const;

const retryLastFrame = async (host: CanvasAgentHost, itemId: string) => {
  const video = requireVideo(host, itemId);
  if (!isLastFrameMissing(video, host.getSnapshot().items)) throw new AgentToolError('nothing_to_retry', LAST_FRAME_ERRORS.nothing_to_retry);
  const outcome = await host.retryLastFrame(itemId);
  if (outcome.status === 'failed') throw new AgentToolError('last_frame_failed', `The last frame could not be fetched: ${outcome.message.slice(0, 200)}`);
  if (outcome.status !== 'placed') throw new AgentToolError(outcome.status, LAST_FRAME_ERRORS[outcome.status]);
  await host.waitForRender();
  if (!host.getSnapshot().items.some(item => item.id === outcome.frameId)) throw new AgentToolError('changed_meanwhile', 'The canvas changed while the frame was being fetched, so nothing was added. Call list_items to see what is there.');
  return { result: { newItemId: outcome.frameId, sourceId: itemId } };
};

export const videoFrameTool = defineTool({
  name: 'video_frame',
  toolClass: 'free',
  description: 'Get a picture from a video. "capture" saves one frame as a new picture beside the video: frame "first", "last" or "current" (what the canvas shows now), or atSeconds for a time. It does not move or stop the video. "retry_last_frame" fetches the model\'s own last frame again for a video that list_items marks lastFrameMissing. Free.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('capture'), Type.Literal('retry_last_frame')]),
    itemId: Type.String({ maxLength: 128 }),
    frame: Type.Optional(Type.Union([Type.Literal('first'), Type.Literal('last'), Type.Literal('current')])),
    atSeconds: Type.Optional(Type.Number({ minimum: 0, maximum: MAX_CLIP_SECONDS })),
  }),
  run: async ({ action, itemId, frame, atSeconds }, { host }) => {
    if (action === 'retry_last_frame') return retryLastFrame(host, itemId);
    if (frame && atSeconds !== undefined) throw new AgentToolError('two_positions', 'Pass either frame or atSeconds, not both.');
    return captureFrame(host, itemId, atSeconds ?? frame ?? 'current');
  },
});

const requirePlayback = (host: CanvasAgentHost, itemId: string): AgentPlayback => {
  requireItem(host, itemId);
  const playback = host.getPlayback(itemId);
  if (!playback) throw new AgentToolError('not_playable', 'Only video and audio items can be played.');
  return playback;
};

const describePlayback = (host: CanvasAgentHost, itemId: string) => {
  const { playing, atSeconds, durationSeconds } = requirePlayback(host, itemId);
  return { itemId, playing, atSeconds: roundSeconds(atSeconds), ...(durationSeconds === null ? {} : { durationSeconds: roundSeconds(durationSeconds) }) };
};

const jumpTo = async (host: CanvasAgentHost, itemId: string, seconds: number) => {
  assertInsideClip(seconds, requirePlayback(host, itemId).durationSeconds);
  const reached = await host.seekMedia(itemId, seconds).catch((error: unknown) => {
    throw new AgentToolError('seek_failed', `Could not jump to that time: ${readError(error)}`);
  });
  if (reached === null) throw new AgentToolError('seek_failed', 'Could not jump to that time right now.');
};

const setPlaying = async (host: CanvasAgentHost, itemId: string, playing: boolean) => {
  assertCanvasIdle(host);
  if (!await host.setPlaying(itemId, playing)) {
    throw new AgentToolError('playback_blocked', playing ? 'The clip could not start. Ask the user to press Play on it.' : 'The clip could not be paused right now.');
  }
  await host.waitForRender();
};

export const mediaPlaybackTool = defineTool({
  name: 'media_playback',
  toolClass: 'free',
  description: 'Play, pause or move through a video or audio item on the canvas, for the user to watch or hear. "play" starts, from atSeconds when given; "pause" stops, and shows the moment at atSeconds when given; "seek" jumps to atSeconds without starting or stopping; "status" reads the position. Clips loop. You cannot hear sound; get_transcript reads speech. To look at or save one moment of a video, use video_frame instead. Free.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('status'), Type.Literal('play'), Type.Literal('pause'), Type.Literal('seek')]),
    itemId: Type.String({ maxLength: 128 }),
    atSeconds: Type.Optional(Type.Number({ minimum: 0, maximum: MAX_CLIP_SECONDS })),
  }),
  run: async ({ action, itemId, atSeconds }, { host }) => {
    requirePlayback(host, itemId);
    if (action === 'seek' && atSeconds === undefined) throw new AgentToolError('missing_time', 'seek needs atSeconds, the time in the clip to jump to.');
    if (action === 'pause') await setPlaying(host, itemId, false);
    if (atSeconds !== undefined && action !== 'status') await jumpTo(host, itemId, atSeconds);
    if (action === 'play') await setPlaying(host, itemId, true);
    const playback = describePlayback(host, itemId);
    return { result: { ...playback, ...(action === 'seek' && playback.playing ? { note: 'Still playing, so it moves on from there. To hold this moment, use pause with atSeconds.' } : {}) } };
  },
});

export const mediaTools = [videoFrameTool, mediaPlaybackTool];
