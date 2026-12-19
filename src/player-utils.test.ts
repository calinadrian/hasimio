import {describe,it,expect} from 'vitest';
import {bufferedUntil,playbackTime,seekPosition,timelineDuration,preparedHlsConfig,torrentPollDelay,episodeHeading,videoQualityFromDimensions,playerSourceInfo} from './player-utils';
describe('player timeline',()=>{
  it('only shows continuous buffered time, including after a backward seek',()=>{
    const ranges={length:2,start:(i:number)=>[0,60][i],end:(i:number)=>[15,87][i]};
    expect(bufferedUntil(ranges,3)).toBe(15);
    expect(bufferedUntil(ranges,30)).toBe(30);
    expect(bufferedUntil(ranges,70)).toBe(87);
  });
  it('formats seconds, feature-length movies, and unavailable live duration',()=>{expect(playbackTime(65.9)).toBe('1:05');expect(playbackTime(7265)).toBe('2:01:05');expect(playbackTime(Infinity)).toBe('--:--');expect(playbackTime(NaN)).toBe('--:--');});
  it('clamps skips to actual prepared video, including nonzero seekable windows',()=>{expect(seekPosition(-10,0,80)).toBe(0);expect(seekPosition(100,0,80)).toBe(80);expect(seekPosition(12,30,90)).toBe(30);expect(seekPosition(45,30,90)).toBe(45);});
  it('does not seek before metadata or with invalid media timing',()=>{expect(seekPosition(10,0,0)).toBeUndefined();expect(seekPosition(10,0,Infinity)).toBeUndefined();expect(seekPosition(NaN,0,60)).toBeUndefined();});
});

describe('prepared movie timeline',()=>{
  it('uses the full movie duration as the prepared playlist grows',()=>{
    expect(timelineDuration(4,7200)).toBe(7200);expect(timelineDuration(60,7200)).toBe(7200);
    expect(timelineDuration(Infinity,7200,60)).toBe(7200);
  });
  it('falls back to playable metadata when the source duration is unavailable',()=>{
    expect(timelineDuration(120)).toBe(120);expect(timelineDuration(Infinity,undefined,40)).toBe(40);
    expect(timelineDuration(NaN,NaN)).toBe(0);
  });
  it('starts prepared movies at zero without live-edge catch-up',()=>{
    expect(preparedHlsConfig.startPosition).toBe(0);expect(preparedHlsConfig.lowLatencyMode).toBe(false);
    expect(preparedHlsConfig.liveMaxLatencyDurationCount).toBe(Infinity);
    expect(preparedHlsConfig.maxLiveSyncPlaybackRate).toBe(1);
  });
});
describe('torrent status polling',()=>{
  it('polls quickly only while playback is being prepared',()=>{
    expect(torrentPollDelay(true,0)).toBe(400);
    expect(torrentPollDelay(false,0)).toBe(1500);
    expect(torrentPollDelay(true,60000)).toBe(1500);
    expect(torrentPollDelay(true,1000,700,2000)).toBe(700);
  });
});
describe('episode heading',()=>{
  it('combines episode number and title without duplicating identical labels',()=>{
    expect(episodeHeading('S2 · E4','Red Menace')).toBe('S2 · E4 · Red Menace');
    expect(episodeHeading('S2 · E4','S2 · E4')).toBe('S2 · E4');
    expect(episodeHeading('S2 · E4')).toBe('S2 · E4');
    expect(episodeHeading(undefined,'Pilot')).toBe('Pilot');
    expect(episodeHeading()).toBeUndefined();
  });
});
describe('player source information',()=>{
  it('formats provider, quality, release, HDR, codec, size, and basename for torrent sources',()=>{
    const info=playerSourceInfo({
      provider:'Torrentio',
      name:'Torrentio\n4k HDR',
      title:'Dune.2021.2160p.UHD.BluRay.REMUX.HDR10.HEVC-GRP\n👤 200 💾 62.4 GB',
      filename:'Dune (2021)/Dune.2021.2160p.UHD.BluRay.REMUX.HDR10.HEVC-GRP.mkv',
      quality:'4K',
      codec:'HEVC',
      sizeBytes:62.4*1024**3,
    },{title:'Dune'});
    expect(info).toEqual({
      tags:['Torrentio','4K','Blu-ray Remux','HDR10','HEVC','62.4 GB'],
      detail:'Dune.2021.2160p.UHD.BluRay.REMUX.HDR10.HEVC-GRP.mkv',
    });
  });
  it('extracts CAM/HDCAM releases and falls back to decoded video resolution when unspecified',()=>{
    const stream={
      provider:'Torrentio',
      name:'Torrentio\nCAM',
      title:'Disclosure.Day.2026.CAM.x264-GRP\n👤 42 💾 1.8 GB ⚙️ 1337x',
      filename:'Disclosure.Day.2026.CAM.x264-GRP.mkv',
      quality:'Other',
      codec:'H.264',
      sizeBytes:1.8*1024**3,
    };
    expect(playerSourceInfo(stream,{title:'Disclosure Day'})).toEqual({
      tags:['Torrentio','CAM','H.264','1.8 GB'],
      detail:'Disclosure.Day.2026.CAM.x264-GRP.mkv',
    });
    expect(playerSourceInfo(stream,{title:'Disclosure Day',videoWidth:1920,videoHeight:800})).toEqual({
      tags:['Torrentio','1080p','CAM','H.264','1.8 GB'],
      detail:'Disclosure.Day.2026.CAM.x264-GRP.mkv',
    });
  });
  it('omits emoji stats lines and generic placeholders when no filename is available',()=>{
    expect(playerSourceInfo({provider:'Torrentio',name:'Torrentio\nCAM',title:'👤 12 💾 1.2 GB'})).toEqual({
      tags:['Torrentio','CAM','1.2 GB'],
      detail:undefined,
    });
    expect(playerSourceInfo({url:'https://example.org/stream.mp4'})).toBeUndefined();
    expect(videoQualityFromDimensions(3840,1600)).toBe('4K');
    expect(videoQualityFromDimensions(1280,720)).toBe('720p');
    expect(videoQualityFromDimensions(0,0)).toBeUndefined();
  });
});
