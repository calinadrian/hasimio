import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import EpisodeList from './EpisodeList';
import type {Meta} from './media';
it('renders a published date, an already-aired episode without a date, and an unknown episode distinctly',()=>{
 const meta:Meta={id:'kitsu:8',name:'Example',type:'series',videos:[
  {id:'kitsu:8:1',episode:1,season:1,released:'2026-10-02',releaseSource:'tvmaze'},
  {id:'kitsu:8:2',episode:2,season:1,aired:true},
  {id:'kitsu:8:3',episode:3,season:1}
 ]};
 const noop=()=>{};
 const output=renderToStaticMarkup(createElement(EpisodeList,{meta,history:{},onSelect:noop,onToggleWatched:noop,onMarkPrevious:noop,onMarkAll:noop,onMarkAllUnwatched:noop,onMarkSeason:noop}));
 expect(output).toContain(new Date(2026,9,2).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric'}));
 expect(output).toContain('Aired · exact date not listed');
 expect(output).toContain('Air date not listed');
 expect(output).toContain('https://www.tvmaze.com');
 expect(output).not.toContain('Release date unavailable');
});

it('refreshes previously cached missing dates once, without retrying failures every time the title opens',async()=>{
 const {needsMetadata}=await import('./catalogs');
 const meta:Meta={id:'kitsu:8',type:'series',name:'A',seasonIds:['kitsu:8'],metadataFetchedAt:1000,videos:[{id:'kitsu:8:1',episode:1}]};
 expect(needsMetadata(meta,1100)).toBe(true);
 expect(needsMetadata({...meta,episodeDatesVersion:2},1100)).toBe(false);
 expect(needsMetadata({...meta,metadataError:'unavailable'},1100)).toBe(false);
});

it('renders matched episode still and title, leaving a neutral placeholder where no still exists',()=>{
 const meta:Meta={id:'kitsu:8',type:'series',name:'A',videos:[
  {id:'kitsu:8:1',episode:1,season:1,title:'Published title',released:'2026-10-02',thumbnail:'https://static.tvmaze.com/episode/1.jpg',episodeDetailsSource:'tvmaze'},
  {id:'kitsu:8:2',episode:2,season:1,released:'2026-10-09'}
 ]};
 const noop=()=>{};
 const output=renderToStaticMarkup(createElement(EpisodeList,{meta,history:{},onSelect:noop,onToggleWatched:noop,onMarkPrevious:noop,onMarkAll:noop,onMarkAllUnwatched:noop,onMarkSeason:noop}));
 expect(output).toContain('Published title');expect(output).toContain('https://static.tvmaze.com/episode/1.jpg');expect(output).toContain('No still');
 expect(output).toContain('Additional episode metadata from');
});
it('refreshes existing version-one date repair when titles/photos are missing, then respects completed refresh and future dates',async()=>{
 const {needsMetadata}=await import('./catalogs');
 const now=Date.parse('2026-12-25T12:00:00Z');
 const meta:Meta={id:'kitsu:8',type:'series',name:'A',metadataFetchedAt:now,episodeDatesVersion:1,seasonIds:['kitsu:8'],videos:[{id:'kitsu:8:1',episode:1,released:'2026-10-02'}]};
 expect(needsMetadata(meta,now)).toBe(true);
 expect(needsMetadata({...meta,episodeDatesVersion:2},now)).toBe(false);
 expect(needsMetadata({...meta,videos:[{...meta.videos![0],released:'2099-01-01'}]},now)).toBe(false);
});

