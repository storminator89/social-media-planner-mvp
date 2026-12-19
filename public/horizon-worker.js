import {paintLandscape} from './horizon.js';

// Own only the landscape while scrubbing. No account or post data crosses here.
const surface=new OffscreenCanvas(1,1);
const context=surface.getContext('2d',{alpha:false});
self.onmessage=({data})=>{
  paintLandscape(context,data);
  const frame=surface.transferToImageBitmap();
  self.postMessage(frame,[frame]);
};
