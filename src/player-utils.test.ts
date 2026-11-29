import {describe,it,expect} from 'vitest';
import {playbackTime,seekPosition,timelineDuration,preparedHlsConfig,torrentPollDelay,episodeHeading} from './player-utils';
describe('player timeline',()=>{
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
