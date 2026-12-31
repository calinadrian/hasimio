import {describe,expect,it} from 'vitest';
import {rankSources} from './stream-options';
import {saveTrackSummary} from './playback-tracks';
import {quickPlayDecision,QUICK_PLAY_GRACE_MS,recoverPlayback,nextRecoveryCandidate,beginPlayback,playbackStartupEvent,MAX_UNCERTAIN_SOURCES,seederWaitBudget,type PlaybackAttempt} from './quick-play';

describe('queued episode playback',()=>{
  it('caps tracker waits independently of whether a candidate is found and resets for the next episode',()=>{
    const first=seederWaitBudget(undefined,'series:1:2',10000);
    expect(first.remainingMs).toBe(6000);
    expect(seederWaitBudget(first.state,'series:1:2',15999).remainingMs).toBe(1);
    expect(seederWaitBudget(first.state,'series:1:2',16000).remainingMs).toBe(0);
    expect(seederWaitBudget(first.state,'series:1:3',16000).remainingMs).toBe(6000);
  });
  it('waits while nothing playable has arrived',()=>{
    expect(quickPlayDecision({loading:true,found:false,usable:false,waitedMs:0})).toEqual({action:'wait'});
    // An unseeded torrent is a last resort, not a reason to stop looking.
    expect(quickPlayDecision({loading:true,found:true,usable:false,waitedMs:60000})).toEqual({action:'wait'});
  });
  it('gives other sources a short grace period, then plays without waiting for slow ones',()=>{
    expect(quickPlayDecision({loading:true,found:true,usable:true,waitedMs:1000})).toEqual({action:'wait',retryInMs:QUICK_PLAY_GRACE_MS-1000});
    expect(quickPlayDecision({loading:true,found:true,usable:true,waitedMs:QUICK_PLAY_GRACE_MS})).toEqual({action:'play'});
  });
  it('plays the best remaining source, or nothing, once every source has answered',()=>{
    expect(quickPlayDecision({loading:false,found:true,usable:false,waitedMs:0})).toEqual({action:'play'});
    expect(quickPlayDecision({loading:false,found:false,usable:false,waitedMs:0})).toEqual({action:'none'});
  });
});

describe('automatic source recovery',()=>{
  const first={infoHash:'a'.repeat(40),fileIdx:3,seeders:12};
  const backup={url:'https://media.example/backup.mp4',provider:'Backup'};
  const attempt:PlaybackAttempt={stream:first,kind:'automatic'};
  it('takes the next distinct usable file in the supplied language ranking',()=>{
    const alias={...first,infoHash:first.infoHash.toUpperCase(),name:'Different provider'};
    const unavailable={infoHash:'b'.repeat(40),seeders:0};
    const replacement=recoverPlayback(attempt,[alias,first,unavailable,backup,{url:'https://media.example/third.mp4'}]);
    expect(replacement).toMatchObject({stream:backup,kind:'fallback'});
    expect(recoverPlayback(replacement,[first])).toBe(replacement);
  });
  it('keeps trying further sources, skipping ones that failed, up to the limit',()=>{
    const a={infoHash:'a'.repeat(40),fileIdx:0},b={infoHash:'b'.repeat(40),fileIdx:0},c={infoHash:'c'.repeat(40),fileIdx:0},d={infoHash:'d'.repeat(40),fileIdx:0};
    const ranked=[a,b,c,d].map(stream=>({...stream,name:'x',title:'👤 9'}));
    const second=recoverPlayback({stream:ranked[0],kind:'automatic'},ranked);
    expect(second.stream).toBe(ranked[1]);
    const third=recoverPlayback(second,ranked);
    expect(third.stream).toBe(ranked[2]);
    const fourth=recoverPlayback(third,ranked);
    expect(fourth.stream).toBe(ranked[3]);
    // Every remaining source was tried: the error is shown.
    expect(recoverPlayback(fourth,ranked)).toBe(fourth);
  });
  it('does not retry the same season-pack source when a slow provider adds its file index',()=>{
    const pack={infoHash:'a'.repeat(40),seeders:12};
    const aka={...pack,fileIdx:3,infoHash:pack.infoHash.toUpperCase()};
    const live={url:'https://fixture.invalid/silent.webm'};
    const attempt:PlaybackAttempt={stream:pack,kind:'automatic',videoId:'kitsu:111:3'};
    saveTrackSummary(pack.infoHash,'kitsu:111:3',[],[],undefined,3);
    expect(recoverPlayback(attempt,[aka,live])).toMatchObject({stream:live,kind:'fallback',videoId:'kitsu:111:3'});
  });
  it('does not discard a different indexed file after an unindexed season pack fails',()=>{
    const pack={infoHash:'d'.repeat(40),seeders:9},third={...pack,fileIdx:3},seventh={...pack,fileIdx:7};
    const known=beginPlayback(pack,'automatic','qa:known:episode');
    saveTrackSummary(pack.infoHash,known.videoId!,[],[],undefined,3);
    const alternative=recoverPlayback(known,[pack,third,seventh]);
    expect(alternative.stream).toBe(seventh);
    expect(recoverPlayback(alternative,[pack,third,seventh])).toBe(alternative);
    const unknown=beginPlayback(pack,'automatic','qa:unresolved:episode');
    const retry3=recoverPlayback(unknown,[pack,third,seventh]),retry7=recoverPlayback(retry3,[pack,third,seventh]);
    expect(retry3.stream).toBe(third);expect(retry7.stream).toBe(seventh);
    expect(recoverPlayback(retry7,[pack,third,seventh])).toBe(retry7);
  });
  it('still tries a low-count or zero-count swarm when no preferred candidate remains',()=>{
    const live={infoHash:'b'.repeat(40),seeders:1};
    const uncertain={infoHash:'c'.repeat(40),seeders:0};
    const second=recoverPlayback(attempt,[first,uncertain,live]);
    expect(second.stream).toBe(live);
    expect(recoverPlayback(second,[first,live,uncertain]).stream).toBe(uncertain);
  });
  it('never retries the same direct HTTP resource just because an extension adds a fragment',()=>{
    const source={url:'https://fixture.invalid/clip.mp4'};
    const first:PlaybackAttempt={stream:source,kind:'automatic'};
    expect(recoverPlayback(first,[{url:source.url+'#t=0'},backup]).stream).toBe(backup);
  });
  it('ignores stale callbacks from previous attempts, and will not switch a started source',()=>{
    const initial=beginPlayback(first,'automatic','kitsu:111:3');
    const failed=playbackStartupEvent(initial,initial.attemptId!,'failed')!;
    const alternative=recoverPlayback(failed,[first,backup]);
    expect(alternative.attemptId).not.toBe(initial.attemptId);
    expect(alternative.failed).toBe(false);
    expect(playbackStartupEvent(alternative,initial.attemptId!,'failed')).toBe(alternative);
    expect(playbackStartupEvent(alternative,initial.attemptId!,'started')).toBe(alternative);
    const started=playbackStartupEvent(alternative,alternative.attemptId!,'started')!;
    expect(recoverPlayback(started,[first])).toBe(started);
    expect(playbackStartupEvent(started,alternative.attemptId!,'failed')).toBe(started);
  });
  it('tries every viable distinct source instead of stopping before a sixth playable candidate',()=>{
    const sources=Array.from({length:MAX_UNCERTAIN_SOURCES+3},(_,i)=>({url:'https://fixture.invalid/test-'+i+'.webm'}));
    let attempt=beginPlayback(sources[0],'automatic','kitsu:111:3');
    for(let i=1;i<sources.length;i++){attempt=recoverPlayback(attempt,sources);expect(attempt.stream).toBe(sources[i]);}
    expect(recoverPlayback(attempt,sources)).toBe(attempt);
    expect(attempt.videoId).toBe('kitsu:111:3');
  });
  it('orders English first, then tries a playable Japanese release rather than stopping',()=>{
    const videoId='kitsu:111:3',english={audioLanguage:'eng',subtitleLanguage:'eng',autoSubtitles:false,preferredQuality:'1080p'} as const;
    const one={url:'https://fixture.invalid/one.webm',title:'Generated.1080p.ENG',quality:'1080p'};
    const two={url:'https://fixture.invalid/two.webm',title:'Generated.720p.ENG',quality:'720p'};
    const three={url:'https://fixture.invalid/three.webm',title:'Generated.1080p.JPN',quality:'1080p'};
    const ranked=rankSources([three,two,one],english,videoId);
    expect(ranked).toEqual([one,two,three]);
    const second=recoverPlayback(beginPlayback(ranked[0],'automatic',videoId),ranked);
    expect(second.stream).toBe(two);
    expect(recoverPlayback(second,ranked).stream).toBe(three);
  });
  it('waits for pending providers before probing uncertain zero-seeder torrents and never caps viable ones',()=>{
    const uncertain=Array.from({length:MAX_UNCERTAIN_SOURCES+2},(_,i)=>({infoHash:String(i+1).repeat(40),seeders:0}));
    let current=beginPlayback(first,'automatic','kitsu:111:3');
    expect(nextRecoveryCandidate(current,uncertain,false)).toBeUndefined();
    for(let i=0;i<MAX_UNCERTAIN_SOURCES;i++)current=recoverPlayback(current,uncertain);
    expect(current.stream).toBe(uncertain[MAX_UNCERTAIN_SOURCES-1]);
    expect(recoverPlayback(current,uncertain)).toBe(current);
    expect(recoverPlayback(current,[backup,...uncertain]).stream).toBe(backup);
  });
  it('explicit retry clears the previous failure before a late provider update',()=>{
    const initial=beginPlayback(first,'manual','kitsu:111:3');
    const failed=playbackStartupEvent(initial,initial.attemptId!,'failed')!;
    expect(playbackStartupEvent(failed,failed.attemptId!,'retrying')).toMatchObject({failed:false});
  });
  it('can switch between different files from the same torrent',()=>{
    const alternative={...first,fileIdx:4};
    expect(recoverPlayback(attempt,[first,alternative]).stream).toBe(alternative);
  });
  it('moves on from a hand-picked source that fails before playing',()=>{
    expect(recoverPlayback({kind:'manual',stream:first},[first,backup])).toMatchObject({stream:backup,kind:'fallback'});
  });
  it('keeps playing sources and the normal error when no alternative is available',()=>{
    expect(recoverPlayback(attempt,[first])).toBe(attempt);
    const current={kind:'started' as const,stream:first};
    expect(recoverPlayback(current,[backup])).toBe(current);
  });
});
