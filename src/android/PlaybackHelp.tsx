export function AndroidPlaybackHelp({television}:{television:boolean}){
  if(television)return <>
    <h4>Remote controls</h4>
    <dl className="cinema-shortcuts">
      <div><dt>Move between controls</dt><dd>D-pad</dd></div>
      <div><dt>Choose or toggle</dt><dd>OK</dd></div>
      <div><dt>Adjust a slider</dt><dd>Left / Right</dd></div>
      <div><dt>Leave a slider</dt><dd>Up, Down or Back</dd></div>
      <div><dt>Close the menu</dt><dd>Back</dd></div>
    </dl>
  </>;
  return <>
    <h4>Touch controls</h4>
    <dl className="cinema-shortcuts">
      <div><dt>Reveal hidden controls</dt><dd>Tap the video</dd></div>
      <div><dt>Rewind / forward 10 seconds</dt><dd>Double-tap the left / right edge</dd></div>
      <div><dt>Toggle fullscreen</dt><dd>Double-tap the center</dd></div>
    </dl>
  </>;
}
