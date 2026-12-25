import {paintLandscape} from './horizon.js';

// Own only the landscape while scrubbing. No account or post data crosses here.
const surface=new OffscreenCanvas(1,1);
const context=surface.getContext('2d',{alpha:false});
self.onmessage=event=>{
  // A dedicated worker receives an empty origin from its owning page.
  // Never accept a Window message, including from an embedded frame.
  if (!(self instanceof DedicatedWorkerGlobalScope)) return;
  if (event.origin !== self.location.origin && event.origin !== '') return;
  const {data}=event;
  if (!data || !Number.isInteger(data.w) || !Number.isInteger(data.h) ||
      data.w<1 || data.h<1 || data.w>2450 || data.h>4096 ||
      ![data.scale,data.x0,data.y0,data.radius,data.minute].every(Number.isFinite) ||
      data.scale<=0 || data.radius<=0) return;
  paintLandscape(context,data);
  const frame=surface.transferToImageBitmap();
  self.postMessage(frame,[frame]);
};
