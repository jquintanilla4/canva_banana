import { Type } from 'typebox';
import type { CanvasImage } from '../../../types';
import type { FramePosition } from '../../videoFrame';
import type { VideoFrameAction, VideoFrameRole } from '../../../utils/videoFrameRoles';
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

const captureFrame = async (host: CanvasAgentHost, itemId: string, frame: FramePosition, destination: VideoFrameAction, signal?: AbortSignal) => {
  const video = requireVideo(host, itemId);
  const documentVersion = host.getSnapshot().documentVersion;
  assertCanvasIdle(host);
  const role = destination === 'canvas' || destination === 'download' ? null : destination;
  const assertRoleAvailable = () => {
    if (role && !host.getVideoFrameRoles().includes(role)) {
      throw new AgentToolError('unsupported_frame_role', 'The active video model cannot use that frame role.', { availableRoles: host.getVideoFrameRoles() });
    }
  };
  assertRoleAvailable();
  if (typeof frame === 'number') assertInsideClip(frame, host.getPlayback(itemId)?.durationSeconds ?? null);
  const captured = await host.prepareVideoFrame(itemId, frame).catch((error: unknown) => {
    throw new AgentToolError('capture_failed', `The frame could not be read: ${readError(error)}`);
  });
  signal?.throwIfAborted();
  assertCanvasIdle(host);
  const current = host.getSnapshot();
  if (current.documentVersion !== documentVersion || !current.items.some(item => item.id === itemId && item.file === video.file)) {
    throw new AgentToolError('changed_meanwhile', 'The video changed while its frame was being read, so nothing was added. Try again.');
  }
  if (destination === 'download') {
    await host.downloadFrame(captured.image);
    return { result: { sourceId: itemId, atSeconds: roundSeconds(captured.atSeconds), fileName: captured.image.file.name, downloadStarted: true } };
  }
  assertRoleAvailable();
  if (role && !host.assignVideoFrame(role, captured.image, itemId)) {
    throw new AgentToolError('frame_assignment_rejected', 'The frame could not be assigned. Check the active model and its reference limits.');
  }
  const { applied, card } = await commitPrepared(host, [{ source: video, image: captured.image, asCopy: true }], 'captureFrame');
  if (applied.length === 0) throw new AgentToolError('changed_meanwhile', 'The video changed while its frame was being read, so nothing was added. Try again.');
  const thumbnail = host.getItemThumbnail(captured.image.id);
  return {
    result: {
      newItemId: captured.image.id,
      sourceId: itemId,
      atSeconds: roundSeconds(captured.atSeconds),
      ...(role ? { assignedRole: role } : {
        next: 'The frame is a new picture beside the video. To continue the video from it, pass newItemId as firstFrameId to generate_video and describe what happens next. Do not open that prompt with "extend" or "continue": those words ask for a video instead of a picture.',
      }),
    },
    ...(card ? { card } : {}),
    images: thumbnail?.ok ? [{ type: 'image' as const, data: thumbnail.data, mimeType: thumbnail.mimeType }] : [],
  };
};

const trimVideo = async (host: CanvasAgentHost, itemId: string, start: number | undefined, end: number | undefined, signal: AbortSignal) => {
  const video = requireVideo(host, itemId);
  if (start === undefined || end === undefined || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    throw new AgentToolError('invalid_range', 'Pass startSeconds and endSeconds with the end after the start.');
  }
  assertInsideClip(end, host.getPlayback(itemId)?.durationSeconds ?? video.videoDuration ?? null);
  const fileName = await host.downloadVideoTrim(itemId, start, end, signal).catch((error: unknown) => {
    signal.throwIfAborted();
    throw new AgentToolError('trim_failed', `The trimmed video could not be downloaded: ${readError(error)}`);
  });
  return { result: { sourceId: itemId, startSeconds: start, endSeconds: end, fileName, downloadStarted: true } };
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

const removeFrameInput = async (host: CanvasAgentHost, itemId: string, role: VideoFrameRole | undefined) => {
  if (!role) throw new AgentToolError('missing_role', 'Pass role: "start", "end", or "reference" to remove that frame input.');
  assertCanvasIdle(host);
  const removed = host.removeVideoFrame(role, itemId);
  if (removed) await host.waitForRender();
  const { selection } = host.getSnapshot();
  return {
    result: {
      removed,
      itemId,
      role,
      selection,
      ...(removed ? {} : { note: 'That item was not assigned to that role.' }),
    },
  };
};

export const videoFrameTool = defineTool({
  name: 'video_frame',
  toolClass: 'free',
  description: 'Get a picture from a video, remove an assigned frame input, or download a trimmed copy. "capture" reads frame "first", "last" or "current" (what the canvas shows now), or atSeconds for a time. destination defaults to "canvas"; use "start", "end" or "reference" to add the picture and assign it to the active video model, or "download" to save the picture without adding it. It does not move or stop the video. "remove" clears itemId from role ("start", "end" or "reference") in the prompt bar without deleting the picture or changing other roles. "trim" downloads a copy between startSeconds and endSeconds without changing the original. "retry_last_frame" fetches the model\'s own last frame again for a video that list_items marks lastFrameMissing. Free.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('capture'), Type.Literal('remove'), Type.Literal('retry_last_frame'), Type.Literal('trim')]),
    itemId: Type.String({ maxLength: 128 }),
    frame: Type.Optional(Type.Union([Type.Literal('first'), Type.Literal('last'), Type.Literal('current')])),
    atSeconds: Type.Optional(Type.Number({ minimum: 0, maximum: MAX_CLIP_SECONDS })),
    destination: Type.Optional(Type.Union([Type.Literal('canvas'), Type.Literal('start'), Type.Literal('end'), Type.Literal('reference'), Type.Literal('download')])),
    role: Type.Optional(Type.Union([Type.Literal('start'), Type.Literal('end'), Type.Literal('reference')])),
    startSeconds: Type.Optional(Type.Number({ minimum: 0, maximum: MAX_CLIP_SECONDS })),
    endSeconds: Type.Optional(Type.Number({ minimum: 0, maximum: MAX_CLIP_SECONDS })),
  }),
  run: async ({ action, itemId, frame, atSeconds, destination, role, startSeconds, endSeconds }, { host, signal }) => {
    if (action === 'remove') return removeFrameInput(host, itemId, role);
    if (action === 'retry_last_frame') return retryLastFrame(host, itemId);
    if (action === 'trim') return trimVideo(host, itemId, startSeconds, endSeconds, signal ?? new AbortController().signal);
    if (frame && atSeconds !== undefined) throw new AgentToolError('two_positions', 'Pass either frame or atSeconds, not both.');
    return captureFrame(host, itemId, atSeconds ?? frame ?? 'current', destination ?? 'canvas', signal);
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
  assertCanvasIdle(host);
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
  description: 'Play, pause or move through a video or audio item on the canvas or in a node, for the user to watch or hear. "play" starts, from atSeconds when given; "pause" stops, and shows the moment at atSeconds when given; "seek" jumps to atSeconds without starting or stopping; "status" reads the position. Clips loop. In the node view the user can also point at a video to preview it without sound, which changes nothing and is not in status. You cannot hear sound; get_transcript reads speech. To look at or save one moment of a video, use video_frame instead. Free.',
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
