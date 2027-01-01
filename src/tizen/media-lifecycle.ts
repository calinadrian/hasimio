/** Memory targets rather than a hard ceiling: the browser needs a complete current
 * fragment/keyframe to decode. HLS itself evicts older ranges after playback. */
export const tizenHlsLimits={
 maxBufferLength:12,maxMaxBufferLength:18,maxBufferSize:12*1024*1024,
 backBufferLength:0,enableWorker:false,capLevelToPlayerSize:true,capLevelOnFPSDrop:true
};
type HlsRelease={stopLoad?:()=>void;destroy:()=>void};
type VideoRelease=Pick<HTMLVideoElement,'pause'|'removeAttribute'|'load'> & Partial<Pick<HTMLVideoElement,'srcObject'>>;
/** A source owns exactly one cleanup. Clear decoder resources even when HLS
 * cleanup fails. Never call this merely for normal pause or an active seek. */
export function mediaRelease(video:VideoRelease,getHls:()=>HlsRelease|undefined){
 let done=false;
 return ()=>{
  if(done)return;done=true;
  const hls=getHls();
  try{hls?.stopLoad?.();}catch{/* Already shutting down. */}
  try{hls?.destroy();}catch{/* Still release the decoder. */}
  try{video.pause();}catch{}
  try{if(video.srcObject)video.srcObject=null;}catch{}
  try{video.removeAttribute('src');}catch{}
  try{video.load();}catch{}
 };
}
