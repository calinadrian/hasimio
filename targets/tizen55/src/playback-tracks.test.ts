import {describe,it,expect,vi,afterEach} from 'vitest';
import {parseVtt,srtToVtt,sourceTrackInfo,trackLabel,saveTrackSummary,defaultAudioTrack,audioAction,captionLines,preferredTrack,sameLanguage,languageName,validTracks} from './playback-tracks';

describe('subtitle and source track information',()=>{
  it('rejects broken track rows and treats unknown language tags as strings',()=>{
    const track={index:0,codec:'aac',default:true,language:'eng'};
    expect(validTracks([track])).toBe(true);
    expect(validTracks([])).toBe(true);
    for(const broken of [null,{...track,language:3},{...track,title:{}},{...track,index:-1}]){
      expect(validTracks([track,broken])).toBe(false);
    }
    expect(sameLanguage('constructor','eng')).toBe(false);
    expect(languageName('constructor')).toBe('constructor');
  });
  it('normalizes language aliases and prioritizes exact or default matches',()=>{
    expect(sameLanguage('RUM','ro')).toBe(true);
    expect(sameLanguage('ron','ro_RO')).toBe(true);
    expect(sameLanguage('pt-PT','pt-BR')).toBe(false);
    expect(sameLanguage('und','und')).toBe(false);
    const tracks=[{index:0,language:'eng',default:true},{index:1,language:'rum'},{index:2,language:'ro',default:true}];
    expect(preferredTrack(tracks,'RON')?.index).toBe(2);
    expect(preferredTrack(tracks,'de')).toBeUndefined();
    expect(preferredTrack(tracks,'')).toBeUndefined();
  });
  it('selects a file’s marked default dub even when it is not the first audio track',()=>{
    const tracks=[{index:0,language:'eng',codec:'ac3',default:false,title:'Commentary'},{index:1,language:'eng',codec:'eac3',default:true}];
    expect(defaultAudioTrack(tracks)).toBe(1);
    expect(defaultAudioTrack([{...tracks[0],index:2}])).toBe(2);
    expect(defaultAudioTrack([])).toBe(0);
  });
  it('starts compatible audio only once the track list is known or its check failed',()=>{
    const tracks=[{index:0,language:'eng',codec:'aac',default:true}];
    expect(audioAction({ready:false,compatible:true,audioTracks:tracks})).toEqual({action:'wait'});
    expect(audioAction({ready:true,compatible:true})).toEqual({action:'wait'});
    expect(audioAction({ready:true,compatible:true,audioTracks:tracks})).toEqual({action:'start'});
    expect(audioAction({ready:true,compatible:true,tracksError:'Could not read tracks.'})).toEqual({action:'start'});
    expect(audioAction({ready:true,compatible:true,audioTracks:[]})).toMatchObject({action:'fail',message:expect.stringContaining('no embedded audio')});
    expect(audioAction({ready:true,compatible:false})).toEqual({action:'stop'});
    expect(audioAction({ready:true,compatible:false,audioTracks:[]})).toEqual({action:'stop'});
  });
  afterEach(()=>vi.unstubAllGlobals());
  it('shows verified track counts even when browser storage is blocked',()=>{vi.stubGlobal('localStorage',{getItem(){throw new Error('Blocked');},setItem(){throw new Error('Blocked');}});const stream={infoHash:'c'.repeat(40)};saveTrackSummary(stream.infoHash,'blocked-storage',[{index:0,language:'jpn',codec:'aac',default:true}],[{index:0,language:'eng',codec:'subrip',default:false}]);expect(sourceTrackInfo(stream,'blocked-storage')).toMatchObject({verified:true,audio:'1 audio / dub track',subtitles:'1 subtitle track'});expect(sourceTrackInfo(stream,'blocked-storage').detail).toContain('Japanese');expect(sourceTrackInfo(stream,'blocked-storage')).toMatchObject({audioNames:['Japanese'],subtitleNames:['English'],audioCount:1,subtitleCount:1});});
  it('groups languages in the row and keeps each track under the correct release heading',()=>{
    const hash='b'.repeat(40);
    saveTrackSummary(hash,'language-summary',[
      {index:0,language:'eng',codec:'aac',default:true},
      {index:1,language:'eng',codec:'aac',default:false,title:'Commentary'},
      {index:2,language:'jpn',codec:'aac',default:false}
    ],[{index:0,language:'und',codec:'subrip',default:false}]);
    const info=sourceTrackInfo({infoHash:hash},'language-summary');
    expect(info).toMatchObject({audioNames:['English','Japanese'],audioCount:3,subtitleNames:['Unspecified'],subtitleCount:1});
    expect(info.audioLabels).toEqual(['English · aac · Default','English · Commentary · aac','Japanese · aac']);
    expect(info.subtitleLabels).toEqual(['Subtitle track 1 · subrip']);
  });
  it('converts SRT timings and retains multiline subtitle text',()=>{
    const cues=parseVtt(srtToVtt('1\r\n00:00:01,500 --> 00:00:04,000\r\nHello\r\nWorld\r\n\r\n'));
    expect(cues).toEqual([{start:1.5,end:4,text:'Hello\nWorld'}]);
  });
  it('ignores unfinished and invalid WebVTT cues during extraction',()=>{
    expect(parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nFirst\n\n00:00:04.000 --> 00:00:05.000\nPart')).toEqual([{start:1,end:3,text:'First'}]);
    expect(parseVtt('WEBVTT\n\ninvalid --> 00:00:02.000\nBad\n\n')).toEqual([]);
  });
  it('labels release hints without presenting them as confirmed tracks',()=>{
    expect(sourceTrackInfo({title:'Movie.DUAL-AUDIO.Multi-Subs.1080p'},'test')).toMatchObject({audio:'Multiple dubs · release tag',subtitles:'Multiple subs · release tag',verified:false});
    expect(sourceTrackInfo({title:'The English Patient.1080p'},'test')).toMatchObject({audio:'Audio check pending',subtitles:'Subtitle check pending'});
  });
  it('identifies subtitle languages and unsupported image tracks',()=>{
    expect(trackLabel({index:0,language:'jpn',codec:'subrip',default:false,supported:true},'Subtitle')).toBe('Japanese · subrip');
    expect(trackLabel({index:1,language:'und',codec:'pgs',default:false,supported:false},'Subtitle')).toContain('Image format (unsupported)');
  });
});

describe('progressively extracted subtitles',()=>{
  it('shows the newest flushed FFmpeg cue before the next cue arrives',()=>{
    expect(parseVtt('WEBVTT\n\n00:01.000 --> 00:03.000\nFirst cue\n')).toEqual([{start:1,end:3,text:'First cue'}]);
  });
  it('accepts whitespace separators and CRLF while preserving multiline text',()=>{
    expect(parseVtt('WEBVTT\r\n\r\n00:01.000 --> 00:03.000\r\nFirst\r\nline\r\n  \r\n00:04.000 --> 00:05.000\r\nSecond\r\n')).toEqual([{start:1,end:3,text:'First\nline'},{start:4,end:5,text:'Second'}]);
  });
  it('ignores comment blocks even when they contain arrows',()=>{
    expect(parseVtt('WEBVTT\n\nNOTE\n00:01.000 --> 00:03.000\nComment\n\n')).toEqual([]);
  });
});

describe('caption markup',()=>{
  it('keeps italic, bold and underline runs across lines and drops other tags',()=>{
    expect(captionLines('<i>Where are you\ngoing?</i> <font color="#ff0">Home</font>').lines).toEqual([[{text:'Where are you',italic:true}],[{text:'going?',italic:true},{text:' '},{text:'Home'}]]);
    expect(captionLines('<v Bob><b>Run</b> &amp; hide</v>').lines).toEqual([[{text:'Run',bold:true},{text:' & hide'}]]);
  });
  it('moves {\an8} cues to the top and removes other override blocks',()=>{
    expect(captionLines(String.raw`{\an8}Sign text`)).toEqual({top:true,lines:[[{text:'Sign text'}]]});
    expect(captionLines(String.raw`{\pos(10,20)}Hello\NWorld`)).toEqual({top:false,lines:[[{text:'Hello'}],[{text:'World'}]]});
    expect(captionLines('<i></i>\n ').lines).toEqual([]);
  });
});
