import {ImageSegmenter} from '@mediapipe/tasks-vision';

let model:ImageSegmenter;
self.onmessage=async({data})=>{
 try{
  if(data.paths){
   model=await ImageSegmenter.createFromOptions(data.paths,{
    baseOptions:{modelAssetBuffer:data.weights},runningMode:'IMAGE',
    outputConfidenceMasks:true,outputCategoryMask:false
   });
   self.postMessage('ready');
   return;
  }
  const frame:ImageBitmap=data;
  try{
   model.segment(frame,result=>{
    const confidence=result.confidenceMasks?.[0]?.getAsFloat32Array();
    if(!confidence||confidence.length!==65536)throw Error('mask size');
    const mask=new Uint8ClampedArray(256*256*4);
    for(let i=0;i<confidence.length;i++)mask[4*i+3]=(confidence[i]-.22)*460;
    self.postMessage(mask,{transfer:[mask.buffer]});
   });
  }finally{frame.close()}
 }catch{self.postMessage('failed')}
};
