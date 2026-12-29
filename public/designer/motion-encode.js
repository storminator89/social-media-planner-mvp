import {silentWebM} from '../narration-webm.js';
import {mp4Clip} from './motion-mp4.js';
import {fps, videoSize, timeline} from './motion.js';
import {motionRenderer} from './motion-render.js';
import {exportName} from './output.js';

export const postLimit = 8 * 1024 * 1024;
const downloadLimit = 64 * 1024 * 1024;
const unsupported = 'In diesem Browser ist kein passender Video-Encoder verfügbar.';
const problem = 'Export unterbrochen. Versuche ein kleineres Format oder einen anderen Browser.';
export function motionFormats(size) {
  const hd = videoSize(size, true),
    sd = videoSize(size);
  const same = hd.width === sd.width && hd.height === sd.height;
  const mp4 = (detailed, dimensions) => ({
    label: detailed ? 'MP4 · HD' : 'MP4',
    extension: 'mp4',
    config: {...dimensions, codec: 'avc1.42E028', avc: {format: 'avc'}}
  });
  return [
    ...(same ? [] : [mp4(true, hd)]),
    mp4(false, sd),
    {label: 'WebM', extension: 'webm', config: {...sd, codec: 'vp8'}}
  ];
}
function settings({config}, frames, compact = false) {
  const cap = compact ? 0.5 : 0.82;
  // Leave room for index overhead and transient keyframes.
  const bitrate = Math.floor(
    Math.min(config.width * config.height * 3.6 + 350000, 7000000, (postLimit * 8 * fps * cap) / frames)
  );
  return {...config, bitrate, framerate: fps, latencyMode: 'quality'};
}
export async function supportedMotionFormats(size) {
  if (!globalThis.VideoEncoder?.isConfigSupported || !globalThis.VideoFrame) return [];
  const configs = motionFormats(size);
  return (
    await Promise.all(
      configs.map(async x => {
        try {
          const ok = await VideoEncoder.isConfigSupported(settings(x, 100));
          return ok.supported ? x : null;
        } catch {
          return null;
        }
      })
    )
  ).filter(Boolean);
}
function bounded(work, signal) {
  return new Promise((resolve, reject) => {
    const cancel = () => finish(signal.reason || Error('Videoexport abgebrochen.'));
    const timer = setTimeout(() => finish(Error(problem)), 25000);
    function finish(error, value) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      if (error) reject(error);
      else resolve(value);
    }
    signal.addEventListener('abort', cancel, {once: true});
    work.then(value => finish(null, value), finish);
    if (signal.aborted) cancel();
  });
}
export async function encodeMotion({
  pages,
  size,
  name,
  pictures,
  format,
  signal,
  onProgress = () => {},
  compact = false
}) {
  if (!format || !globalThis.VideoEncoder || !globalThis.VideoFrame) throw Error(unsupported);
  signal.throwIfAborted();
  const line = timeline(pages),
    opts = settings(format, line.frames, compact);
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const render = motionRenderer(canvas, size, pages, pictures, line);
  const video = [];
  let issue,
    config,
    total = 0;
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      if (issue || signal.aborted) return;
      if ((total += chunk.byteLength) > downloadLimit) {
        issue = Error('Das Video ist zu groß. Bitte kürzen oder die Auflösung verringern.');
        return;
      }
      const header = metadata?.decoderConfig?.description;
      if (header) {
        const next = new Uint8Array(header);
        if (config && (config.length !== next.length || config.some((v, i) => next[i] !== v))) {
          issue = Error(problem);
          return;
        }
        config = next.slice();
      }
      const frame = new Uint8Array(chunk.byteLength);
      chunk.copyTo(frame);
      video.push({key: chunk.type === 'key', timestamp: chunk.timestamp, data: frame});
    },
    error() {
      issue = Error(problem);
    }
  });
  const check = () => {
    signal.throwIfAborted();
    if (issue) throw issue;
  };
  const drain = async () => {
    check();
    await bounded(encoder.flush(), signal);
    check();
  };
  try {
    encoder.configure(opts);
    onProgress(0);
    for (let i = 0; i < line.frames; i++) {
      check();
      const {local} = render.render(i);
      const frame = new VideoFrame(canvas, {timestamp: i * 40000, duration: 40000});
      try {
        encoder.encode(frame, {keyFrame: !local || !(local % 50)});
      } finally {
        frame.close();
      }
      if (encoder.encodeQueueSize >= 6 || (i + 1) % 10 === 0) {
        await drain();
        onProgress((i + 1) / line.frames);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    await drain();
    if (video.length !== line.frames) throw Error(problem);
    const mux = format.extension === 'mp4' ? mp4Clip : silentWebM;
    const blob = mux({...opts, config, video});
    if (!blob.size || blob.size > downloadLimit) throw Error('Das Video ist zu groß.');
    onProgress(1);
    return new File([blob], exportName(name) + '.' + format.extension, {type: blob.type});
  } catch (error) {
    if (signal.aborted || issue) check();
    if (error instanceof DOMException) throw Error(problem);
    throw error;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    render.close();
    canvas.width = canvas.height = 1;
  }
}
