import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import EpisodeList from './EpisodeList';
import {isUpcomingEpisode,watchableEpisodes,hasWatchProgress} from './episode-watch';
import {progressKey,type PlaybackProgress} from './playback-progress';
import type {Meta} from './media';

const meta:Meta={id:'fixture-show',name:'Sample series',type:'series',videos:[
  {id:'e1',episode:1,season:1,title:'Pilot',released:'2020-03-01'},
  {id:'e2',episode:2,season:1,title:'The crossing',released:'2020-03-08',thumbnail:'https://example.invalid/still.jpg',runtime:24},
  {id:'e3',episode:3,season:1,title:'After the crossing',released:'2099-01-01'},
  {id:'e4',episode:1,season:2,title:'A new season',aired:true},
]};
const noop=()=>{};
const watched:PlaybackProgress={duration:1440,position:1440,updatedAt:10,completed:true};
const partial:PlaybackProgress={duration:1440,position:660,updatedAt:20,completed:false};
it('locks only known future releases and never includes them in watchable bulk scopes',()=>{
 const now=Date.parse('2026-01-01T12:00:00Z');
 expect(isUpcomingEpisode(meta.videos![2],now)).toBe(true);
 expect(watchableEpisodes(meta.videos!,now).map(v=>v.id)).toEqual(['e1','e2','e4']);
 expect(hasWatchProgress(partial)).toBe(true);expect(hasWatchProgress(watched)).toBe(true);
 expect(hasWatchProgress(undefined)).toBe(false);expect(hasWatchProgress({...partial,position:0})).toBe(false);
});
it('renders compact season and watch controls, individual checked state, upcoming restriction and resume information',()=>{
 const output=renderToStaticMarkup(createElement(EpisodeList,{meta,episode:'e2',history:{[progressKey('series','e1')]:watched,[progressKey('series','e2')]:partial},onSelect:noop,onToggleWatched:noop,onMarkPrevious:noop,onMarkAll:noop,onMarkAllUnwatched:noop,onMarkSeason:noop}));
 expect(output).toContain('aria-haspopup="menu"');expect(output).not.toContain('<select');
 expect(output).toContain('Manage watched');expect(output).toContain('of 2 watched');expect(output).toContain('1 upcoming');
 expect(output).toContain('aria-pressed="true"');expect(output).toContain('aria-pressed="false"');
 expect(output).toContain('episode-watch-check');expect(output).toContain('is upcoming and cannot be marked watched');
 expect(output).toContain('aria-valuenow="46"');expect(output).toContain('13m left');expect(output).toContain('24 min');expect(output).toContain('No still');
});
