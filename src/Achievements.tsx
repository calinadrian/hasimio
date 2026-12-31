import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {Check,ChevronLeft,ChevronRight,Crown,Film,LayoutGrid,ListVideo,Play,Rows3,Search,Sparkles,Trophy,X} from 'lucide-react';
import {episodeLabel,releasedEpisodes,type Meta} from './media';
import PosterImage,{ArtImage} from './PosterImage';
import {backdropSources,posterSources} from './poster-artwork';
import {episodeOrder,progressKey,restoreProgress,savedProgress,setWatched,type ProgressMap,type WatchTarget} from './playback-progress';
import {formatWatchTime} from './watch-time';
import {notify,watchSaveError,setToastContainer} from './Toast';
import {
  achievementsSummary,
  nextAchievement,
  loadAchievementPrefs,
  newlyUnlockedAchievements,
  saveAchievementPrefs,
  type AchievementCategory,
  type AchievementCrest,
  type AchievementEntryProgress,
  type AchievementLayout,
  type AchievementOrderMode,
  type SeriesAchievementProgress,
  type SubAchievementProgress,
  type UnlockedAchievementNotice,
} from './achievement-series';
import ProgressiveList from './ProgressiveList';
import './achievements.css';

type FilterKind='all'|'in-progress'|'unlocked'|'locked';
type CategoryFilter='all'|AchievementCategory;
type ChecklistTarget={universeId:string;subId?:string};

function formatShortDate(timestamp?:number){
  if(!timestamp)return '';
  const date=new Date(timestamp),today=new Date();
  if(date.toDateString()===today.toDateString())return 'Today';
  const yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
  if(date.toDateString()===yesterday.toDateString())return 'Yesterday';
  return date.toLocaleDateString(undefined,{month:'short',day:'numeric',...(date.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})});
}

function formatUnlockToast(unlocked:UnlockedAchievementNotice[]){
  const primary=unlocked[0];
  const extra=unlocked.length>1?` (+${unlocked.length-1} more)`:'';
  return primary.isGrand
    ?`Grand Achievement unlocked · ${primary.achievementName} (${primary.title})${extra}`
    :`Achievement unlocked · ${primary.achievementName} (${primary.title})${extra}`;
}

function CrestIcon({crest}:{crest:AchievementCrest}){
  switch(crest){
    case 'avengers':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="13.5" stroke="currentColor" strokeWidth="2" opacity="0.88"/>
        <path d="M12.5 25.5L18.5 9.5L22.5 21.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M14.5 20.5H23.5L21 18.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>;
    case 'infinity':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="11" stroke="currentColor" strokeWidth="1.6" opacity="0.55"/>
        <circle cx="18" cy="7.5" r="2.3" fill="currentColor"/>
        <circle cx="27" cy="13" r="2.3" fill="currentColor"/>
        <circle cx="27" cy="23" r="2.3" fill="currentColor"/>
        <circle cx="18" cy="28.5" r="2.3" fill="currentColor"/>
        <circle cx="9" cy="23" r="2.3" fill="currentColor"/>
        <circle cx="9" cy="13" r="2.3" fill="currentColor"/>
      </svg>;
    case 'shield':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="13" stroke="currentColor" strokeWidth="2.1"/>
        <circle cx="18" cy="18" r="8.2" stroke="currentColor" strokeWidth="1.5" opacity="0.7"/>
        <path d="M18 12.2L19.6 16.1L23.8 16.4L20.5 19.1L21.6 23.2L18 20.9L14.4 23.2L15.5 19.1L12.2 16.4L16.4 16.1Z" fill="currentColor"/>
      </svg>;
    case 'arc':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12.5" stroke="currentColor" strokeWidth="2"/>
        <polygon points="18,10.5 24.8,22.5 11.2,22.5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="18" cy="18.5" r="2.3" fill="currentColor"/>
      </svg>;
    case 'hammer':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="9" y="8" width="18" height="10" rx="2.5" stroke="currentColor" strokeWidth="2.1"/>
        <line x1="18" y1="18" x2="18" y2="29" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"/>
        <line x1="15" y1="29" x2="21" y2="29" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
      </svg>;
    case 'spider':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="13" r="3" fill="currentColor"/>
        <ellipse cx="18" cy="21" rx="4.2" ry="5.2" fill="currentColor"/>
        <path d="M14 16L8 11M22 16L28 11M13.5 19.5L7 19.5M22.5 19.5L29 19.5M14.5 23L8.5 28M21.5 23L27.5 28" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"/>
      </svg>;
    case 'guardians':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="7" y="10" width="22" height="16" rx="3" stroke="currentColor" strokeWidth="2"/>
        <circle cx="13.5" cy="18" r="2.6" stroke="currentColor" strokeWidth="1.8"/>
        <circle cx="22.5" cy="18" r="2.6" stroke="currentColor" strokeWidth="1.8"/>
        <line x1="16" y1="18" x2="20" y2="18" stroke="currentColor" strokeWidth="1.6"/>
      </svg>;
    case 'ant':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2.5"/>
        <circle cx="18" cy="18" r="6.8" stroke="currentColor" strokeWidth="2"/>
        <circle cx="18" cy="18" r="2.2" fill="currentColor"/>
      </svg>;
    case 'wakanda':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M10 10L15 14H21L26 10L27 21L18 28L9 21Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M13 18.5L16 19.5M23 18.5L20 19.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
      </svg>;
    case 'mystic':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12.5" stroke="currentColor" strokeWidth="1.9"/>
        <rect x="11.5" y="11.5" width="13" height="13" stroke="currentColor" strokeWidth="1.6" opacity="0.8"/>
        <rect x="11.5" y="11.5" width="13" height="13" transform="rotate(45 18 18)" stroke="currentColor" strokeWidth="1.6" opacity="0.8"/>
        <circle cx="18" cy="18" r="2.4" fill="currentColor"/>
      </svg>;
    case 'defenders':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M10 9H26V20C26 24.5 22.5 27.5 18 29C13.5 27.5 10 24.5 10 20V9Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
        <path d="M14.5 15V22M21.5 15V22M14.5 18.5H21.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'cosmic':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 6L20.5 14.5L29 18L20.5 21.5L18 30L15.5 21.5L7 18L15.5 14.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="18" cy="18" r="2.5" fill="currentColor"/>
      </svg>;
    case 'heroes':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon points="18,7 28,13 28,23 18,29 8,23 8,13" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M18 12L21 18L18 24L15 18Z" fill="currentColor"/>
      </svg>;
    case 'harry-potter':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon points="18,6 30,28 6,28" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
        <circle cx="18" cy="21" r="6.2" stroke="currentColor" strokeWidth="1.8"/>
        <line x1="18" y1="6" x2="18" y2="28" stroke="currentColor" strokeWidth="1.8"/>
      </svg>;
    case 'beasts':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="7.5" y="11" width="21" height="16" rx="2.5" stroke="currentColor" strokeWidth="2"/>
        <path d="M14 11V8.5C14 7.7 14.7 7 15.5 7H20.5C21.3 7 22 7.7 22 8.5V11" stroke="currentColor" strokeWidth="2"/>
        <line x1="7.5" y1="18" x2="28.5" y2="18" stroke="currentColor" strokeWidth="1.7"/>
        <rect x="16" y="16" width="4" height="4" rx="1" fill="currentColor"/>
      </svg>;
    case 'hogwarts-tv':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M11 8H25V16C25 21 22 25 18 27C14 25 11 21 11 16V8Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M15 14H21M18 11V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'star-wars':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 6L20.8 14.2L29 17L20.8 19.8L18 28L15.2 19.8L7 17L15.2 14.2L18 6Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="18" cy="17" r="2.2" fill="currentColor"/>
      </svg>;
    case 'rebel':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 7C11.5 10.5 8 15 9.5 22C10.5 26 14 28.5 18 29C22 28.5 25.5 26 26.5 22C28 15 24.5 10.5 18 7Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M18 11V25M13.5 18L18 13.5L22.5 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>;
    case 'clone':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M10 15C10 10 13.5 7 18 7C22.5 7 26 10 26 15V26L21 29H15L10 26V15Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M12.5 16.5H23.5M18 16.5V27" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
      </svg>;
    case 'mandalorian':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M9 17C9 11 13 7 18 7C23 7 27 11 27 17V25L21.5 29H14.5L9 25V17Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M12 15.5H24L21.5 18.5H19.5V28H16.5V18.5H14.5L12 15.5Z" fill="currentColor"/>
      </svg>;
    case 'sequel':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <line x1="10" y1="26" x2="26" y2="10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1="26" y1="26" x2="10" y2="10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <circle cx="18" cy="18" r="3" fill="currentColor"/>
      </svg>;
    case 'visions':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="11.5" stroke="currentColor" strokeWidth="2"/>
        <path d="M10 22C13 15 23 15 26 22" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <circle cx="18" cy="14" r="2.2" fill="currentColor"/>
      </svg>;
    case 'hobbit':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12" stroke="currentColor" strokeWidth="2.2"/>
        <circle cx="18" cy="18" r="2.2" fill="currentColor"/>
        <line x1="18" y1="6" x2="18" y2="12" stroke="currentColor" strokeWidth="1.5" opacity="0.6"/>
        <line x1="18" y1="24" x2="18" y2="30" stroke="currentColor" strokeWidth="1.5" opacity="0.6"/>
      </svg>;
    case 'lore':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M8 26L15 11L20 20L23.5 14L28 26H8Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="24" cy="9.5" r="2" fill="currentColor"/>
      </svg>;
    case 'throne':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M9 26L11 11L15 17L18 8L21 17L25 11L27 26H9Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <line x1="8" y1="29" x2="28" y2="29" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'dragon':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 7C13 10 10 14 10 19C10 24 14 28 18 29C22 28 26 24 26 19C26 15 23 11 18 7Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M15 22C15 19 18 16 18 13C20 15 21 18 21 21C21 23 19.5 25 18 25C16.5 25 15 23.5 15 22Z" fill="currentColor"/>
      </svg>;
    case 'flask':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M14 7H22M15.5 7V14L9.5 24.5A2.5 2.5 0 0 0 11.7 28H24.3A2.5 2.5 0 0 0 26.5 24.5L20.5 14V7" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
        <line x1="12" y1="22" x2="24" y2="22" stroke="currentColor" strokeWidth="1.8"/>
      </svg>;
    case 'bat':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M6 17C9 13 12 13 15 16L16.5 12L18 14.5L19.5 12L21 16C24 13 27 13 30 17C26 18 24 20 22 24C20.5 21.5 19.2 21.5 18 24C16.8 21.5 15.5 21.5 14 24C12 20 10 18 6 17Z" fill="currentColor"/>
      </svg>;
    case 'superman':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon points="11,9 25,9 29,16 18,29 7,16" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
        <path d="M14 14H22L15 21H21" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>;
    case 'xmen':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="13" stroke="currentColor" strokeWidth="2.1"/>
        <line x1="10.5" y1="10.5" x2="25.5" y2="25.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
        <line x1="25.5" y1="10.5" x2="10.5" y2="25.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
      </svg>;
    case 'claws':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M11 8L13 28M18 7L18 29M25 8L23 28" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"/>
      </svg>;
    case 'wick':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12" stroke="currentColor" strokeWidth="2.2"/>
        <circle cx="18" cy="18" r="7.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 2"/>
        <polygon points="18,12 21.5,18 18,24 14.5,18" fill="currentColor"/>
      </svg>;
    case 'dino':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12.5" stroke="currentColor" strokeWidth="2"/>
        <path d="M13 24V15C13 11.5 16 10 20 10C22.5 10 24 11.5 24 13.5C24 15.5 22 16.5 19.5 16.5H17V20L21 24" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>;
    case 'alien':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <ellipse cx="18" cy="19" rx="8.5" ry="11" stroke="currentColor" strokeWidth="2.1"/>
        <path d="M14 13L18 16L22 13M13 20H23M15 24H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      </svg>;
    case 'dune':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="14" r="6" stroke="currentColor" strokeWidth="2"/>
        <path d="M6 25C11 20 15 21 19 24C23 27 26 22 30 21" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"/>
        <path d="M8 29C14 25 22 25 28 29" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.7"/>
      </svg>;
    case 'bond':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12.5" stroke="currentColor" strokeWidth="2"/>
        <circle cx="18" cy="18" r="5" stroke="currentColor" strokeWidth="2"/>
        <line x1="18" y1="5.5" x2="18" y2="11" stroke="currentColor" strokeWidth="2"/>
        <line x1="18" y1="25" x2="18" y2="30.5" stroke="currentColor" strokeWidth="2"/>
        <line x1="5.5" y1="18" x2="11" y2="18" stroke="currentColor" strokeWidth="2"/>
        <line x1="25" y1="18" x2="30.5" y2="18" stroke="currentColor" strokeWidth="2"/>
      </svg>;
    case 'mission':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M8 23C12 16 17 15 22 15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
        <path d="M24 9L25.5 13.5L30 15L25.5 16.5L24 21L22.5 16.5L18 15L22.5 13.5Z" fill="currentColor"/>
      </svg>;
    case 'matrix':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M11 8V28M18 11V25M25 8V28" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeDasharray="4 3"/>
      </svg>;
    case 'pirate':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="16" r="7.5" stroke="currentColor" strokeWidth="2"/>
        <circle cx="15.5" cy="15.5" r="1.4" fill="currentColor"/>
        <circle cx="20.5" cy="15.5" r="1.4" fill="currentColor"/>
        <path d="M11 27L25 22M25 27L11 22" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'wheel':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12" stroke="currentColor" strokeWidth="2.2"/>
        <circle cx="18" cy="18" r="3" stroke="currentColor" strokeWidth="2"/>
        <path d="M18 6V15M18 21V30M6 18H15M21 18H30" stroke="currentColor" strokeWidth="1.9"/>
      </svg>;
    case 'rose':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 29V18" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"/>
        <circle cx="18" cy="13.5" r="6" stroke="currentColor" strokeWidth="2"/>
        <path d="M15 13.5C15 11.8 16.3 10.5 18 10.5C19.7 10.5 21 11.8 21 13.5C21 15 19.7 16 18 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        <path d="M18 24C21 22 23 23 24 25C21.5 26 19.5 25.5 18 24Z" fill="currentColor"/>
      </svg>;
    case 'toystory':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 7L21 14L28.5 14.8L22.8 19.8L24.5 27.2L18 23.3L11.5 27.2L13.2 19.8L7.5 14.8L15 14Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="18" cy="17.5" r="2.2" fill="currentColor"/>
      </svg>;
    case 'ghibli':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M12 13L13.5 7L16.5 12H19.5L22.5 7L24 13C26.5 15 27.5 18 27 22C26.5 26 23 28.5 18 28.5C13 28.5 9.5 26 9 22C8.5 18 9.5 15 12 13Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="14.5" cy="17.5" r="1.4" fill="currentColor"/>
        <circle cx="21.5" cy="17.5" r="1.4" fill="currentColor"/>
      </svg>;
    case 'kaiju':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M7 26L11 16L14 21L18 8L22 21L25 16L29 26H7Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
        <line x1="9" y1="29.5" x2="27" y2="29.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'conjuring':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 6V30M11 14H25" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/>
        <circle cx="18" cy="14" r="4.5" stroke="currentColor" strokeWidth="1.6" opacity="0.75"/>
      </svg>;
    case 'zombie':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12" stroke="currentColor" strokeWidth="2"/>
        <path d="M9 14L27 22M9 22L27 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <circle cx="18" cy="18" r="2.6" fill="currentColor"/>
      </svg>;
    case 'boys':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M20.5 6L10.5 19H17.5L15.5 30L25.5 17H18.5L20.5 6Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
      </svg>;
    case 'ranch':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M10 9L18 18L26 9M18 18V29" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M12 25H24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.7"/>
      </svg>;
    case 'terminator':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="8" y="9" width="20" height="18" rx="4" stroke="currentColor" strokeWidth="2"/>
        <circle cx="14" cy="18" r="2.2" fill="currentColor"/>
        <circle cx="22" cy="18" r="3" stroke="currentColor" strokeWidth="1.9"/>
        <circle cx="22" cy="18" r="1.2" fill="currentColor"/>
      </svg>;
    case 'predator':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon points="18,9 27,25 9,25" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 2.5" opacity="0.65"/>
        <circle cx="18" cy="11.5" r="2.6" fill="currentColor"/>
        <circle cx="11.5" cy="23.5" r="2.6" fill="currentColor"/>
        <circle cx="24.5" cy="23.5" r="2.6" fill="currentColor"/>
      </svg>;
    case 'mockingjay':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12.5" stroke="currentColor" strokeWidth="2"/>
        <path d="M10 21C13 15 17 12 24 11C21 15 21 19 25 22C20 22 16 21 12 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        <line x1="10" y1="26" x2="26" y2="10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.75"/>
      </svg>;
    case 'faction':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12.5" stroke="currentColor" strokeWidth="2"/>
        <path d="M18 10C15 14 14 17 15 21C16 24 20 24 21 21C22 17 21 14 18 10Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="18" cy="19.5" r="1.8" fill="currentColor"/>
      </svg>;
    case 'maze':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M8 8H28V28H11V12H24V24H15V16H20V20" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>;
    case 'fang':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M23.5 9.5A10.5 10.5 0 1 0 26 24.5A8.2 8.2 0 1 1 23.5 9.5Z" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
        <circle cx="23" cy="14" r="1.6" fill="currentColor"/>
      </svg>;
    case 'narnia':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 7L22 11V16H14V11L18 7Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <line x1="18" y1="16" x2="18" y2="29" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
        <line x1="13" y1="29" x2="23" y2="29" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
      </svg>;
    case 'pandora':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 7C12 13 10 19 18 29C26 19 24 13 18 7Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M18 11V25M14 17L18 20L22 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>;
    case 'fedora':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M11 21L13.5 12.5C14.5 11.5 16.5 12.5 18 12.5C19.5 12.5 21.5 11.5 22.5 12.5L25 21" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
        <path d="M6.5 22.5C12 20.5 24 20.5 29.5 22.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"/>
      </svg>;
    case 'delorean':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="8" y="7" width="20" height="22" rx="3.5" stroke="currentColor" strokeWidth="2"/>
        <path d="M13 12L18 18L23 12M18 18V25" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="18" cy="18" r="2" fill="currentColor"/>
      </svg>;
    case 'autobot':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon points="10,9 18,7 26,9 27,20 22,28 14,28 9,20" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M13 16L16.5 17.5M23 16L19.5 17.5M14.5 23H21.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'apes':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon points="18,6 30,18 18,30 6,18" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
        <line x1="18" y1="6" x2="18" y2="30" stroke="currentColor" strokeWidth="1.8"/>
        <line x1="6" y1="18" x2="30" y2="18" stroke="currentColor" strokeWidth="1.8"/>
      </svg>;
    case 'wasteland':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="11" stroke="currentColor" strokeWidth="2.2"/>
        <circle cx="18" cy="18" r="4" stroke="currentColor" strokeWidth="2"/>
        <path d="M18 4V7M18 29V32M4 18H7M29 18H32M8 8L10.5 10.5M25.5 25.5L28 28M28 8L25.5 10.5M10.5 25.5L8 28" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'boxing':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M12 10H23C25.5 10 27 12 27 14.5V19C27 22 24.5 24 21.5 24H13C10.5 24 9 22 9 19.5V14C9 11.5 10.5 10 12 10Z" stroke="currentColor" strokeWidth="2.1"/>
        <rect x="12" y="24" width="12" height="5" rx="1.5" stroke="currentColor" strokeWidth="2"/>
      </svg>;
    case 'crosshair':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="10.5" stroke="currentColor" strokeWidth="2"/>
        <circle cx="18" cy="18" r="2.3" fill="currentColor"/>
        <path d="M18 5V11M18 25V31M5 18H11M25 18H31" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>;
    case 'tower':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M11 29V11L18 6L25 11V29H11Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M15 15H21M15 20H21M15 25H21" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"/>
      </svg>;
    case 'diamond':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon points="12,9 24,9 29,16 18,29 7,16" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M7 16H29M12 9L15 16L18 29L21 16L24 9" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/>
      </svg>;
    case 'magnifying':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="8.5" stroke="currentColor" strokeWidth="2.2"/>
        <line x1="22.2" y1="22.2" x2="29" y2="29" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"/>
      </svg>;
    case 'silent':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M8 18H12L15 11L19 25L22 16L25 18H28" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
        <line x1="8" y1="28" x2="28" y2="8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/>
      </svg>;
    case 'scream':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M11 14C11 9.5 14 7 18 7C22 7 25 9.5 25 14C25 19.5 22.5 27.5 18 29C13.5 27.5 11 19.5 11 14Z" stroke="currentColor" strokeWidth="2"/>
        <ellipse cx="15" cy="15" rx="1.6" ry="2.2" fill="currentColor"/>
        <ellipse cx="21" cy="15" rx="1.6" ry="2.2" fill="currentColor"/>
        <ellipse cx="18" cy="23" rx="2" ry="3.4" fill="currentColor"/>
      </svg>;
    case 'ogre':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="20" r="9" stroke="currentColor" strokeWidth="2.1"/>
        <path d="M11 14L7 8L13 11M25 14L29 8L23 11" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="15" cy="19" r="1.4" fill="currentColor"/>
        <circle cx="21" cy="19" r="1.4" fill="currentColor"/>
      </svg>;
    case 'toothless':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M6 19C9 12 14 11 18 15C22 11 27 12 30 19C26 19 22 21 18 27C14 21 10 19 6 19Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <circle cx="18" cy="17.5" r="1.8" fill="currentColor"/>
      </svg>;
    case 'panda':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12" stroke="currentColor" strokeWidth="2"/>
        <path d="M18 6A6 6 0 0 1 18 18A6 6 0 0 0 18 30" stroke="currentColor" strokeWidth="2"/>
        <circle cx="18" cy="12" r="1.8" fill="currentColor"/>
        <circle cx="18" cy="24" r="1.8" stroke="currentColor" strokeWidth="1.8"/>
      </svg>;
    case 'minion':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="9.5" stroke="currentColor" strokeWidth="2.4"/>
        <circle cx="18" cy="18" r="3.4" fill="currentColor"/>
        <line x1="5" y1="18" x2="8.5" y2="18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/>
        <line x1="27.5" y1="18" x2="31" y2="18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/>
      </svg>;
    case 'acorn':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 6V10M10 15C10 11 13.5 9.5 18 9.5C22.5 9.5 26 11 26 15H10Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M12 15C12 22 14.5 26.5 18 29C21.5 26.5 24 22 24 15" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
      </svg>;
    case 'sunglasses':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="6" y="14" width="10.5" height="8" rx="2.5" stroke="currentColor" strokeWidth="2.1"/>
        <rect x="19.5" y="14" width="10.5" height="8" rx="2.5" stroke="currentColor" strokeWidth="2.1"/>
        <line x1="16.5" y1="17" x2="19.5" y2="17" stroke="currentColor" strokeWidth="2.1"/>
      </svg>;
    case 'scarab':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <ellipse cx="18" cy="19" rx="7" ry="9" stroke="currentColor" strokeWidth="2"/>
        <path d="M18 10V28M11 17H25M9 12L13 14M27 12L23 14M9 24L12 22M27 24L24 22" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"/>
      </svg>;
    case 'cards':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="10" y="8" width="16" height="20" rx="2.5" stroke="currentColor" strokeWidth="2"/>
        <polygon points="18,13 21.5,18 18,23 14.5,18" fill="currentColor"/>
      </svg>;
    case 'umbrella':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M7 18C8.5 11.5 13 8.5 18 8.5C23 8.5 27.5 11.5 29 18H7Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M18 18V26.5C18 28.2 19.3 29.5 21 29.5C22.4 29.5 23.5 28.4 23.5 27" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"/>
      </svg>;
    case 'wolfpack':
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="8" y="8" width="20" height="20" rx="4" stroke="currentColor" strokeWidth="2"/>
        <circle cx="13.5" cy="13.5" r="1.7" fill="currentColor"/>
        <circle cx="22.5" cy="13.5" r="1.7" fill="currentColor"/>
        <circle cx="18" cy="18" r="1.7" fill="currentColor"/>
        <circle cx="13.5" cy="22.5" r="1.7" fill="currentColor"/>
        <circle cx="22.5" cy="22.5" r="1.7" fill="currentColor"/>
      </svg>;
    default:
      return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="11.5" stroke="currentColor" strokeWidth="3.2"/>
        <circle cx="18" cy="18" r="7.5" stroke="currentColor" strokeWidth="1" strokeDasharray="2.5 2.5" opacity="0.65"/>
      </svg>;
  }
}

function Medallion({
  crest,
  status,
  size,
  grand=false,
  justUnlocked=false,
}:{
  crest:AchievementCrest;
  status:'locked'|'in-progress'|'unlocked';
  size?:'xs'|'sm'|'lg';
  grand?:boolean;
  justUnlocked?:boolean;
}){
  const stateClass=status==='unlocked'?'is-unlocked':status==='in-progress'?'is-progress':'is-locked';
  return <span className={`ach-medallion ${stateClass}${size?' is-'+size:''}${grand?' is-grand':''}${justUnlocked?' just-unlocked':''}`} aria-hidden="true">
    <span className="ach-medallion-shine"/>
    <CrestIcon crest={crest}/>
    {grand&&<span className="ach-grand-crown"><Crown size={11} strokeWidth={2.5}/></span>}
  </span>;
}

function OrderToggle({
  label,
  labels,
  mode,
  onChange,
}:{
  label:string;
  labels:{story:string;release:string};
  mode:AchievementOrderMode;
  onChange:(mode:AchievementOrderMode)=>void;
}){
  return <div className="ach-order-toggle" role="group" aria-label={label}>
    <button type="button" aria-pressed={mode==='story'} onClick={()=>onChange('story')}>{labels.story}</button>
    <button type="button" aria-pressed={mode==='release'} onClick={()=>onChange('release')}>{labels.release}</button>
  </div>;
}

function entrySubtitle(item:AchievementEntryProgress){
  const {entry}=item;
  if(item.watched)return item.watchedAt?`Watched ${formatShortDate(item.watchedAt)}`:'Watched';
  if(entry.type==='series'&&item.episodesWatched&&item.episodesTotal){
    return `${item.episodesWatched}/${item.episodesTotal} ep watched`;
  }
  if(item.inProgressPercent)return `${item.inProgressPercent}% watched`;
  if(item.isNext)return entry.type==='series'?'Up next · Series':`Up next · ${entry.year}`;
  if(entry.type==='series'){
    const ep=item.episodesTotal??entry.episodes;
    return ep?`${entry.year} · ${ep} ep`:`${entry.year} · Series`;
  }
  return `${entry.year} · ${formatWatchTime(entry.runtimeMinutes*60)}`;
}

function FilmTile({
  item,
  prevWatched,
  nextWatched,
  nextIsUpNext,
  onOpen,
  onToggleWatched,
}:{
  item:AchievementEntryProgress;
  prevWatched?:boolean;
  nextWatched?:boolean;
  nextIsUpNext:boolean;
  onOpen:(meta:Meta)=>void;
  onToggleWatched:(item:AchievementEntryProgress)=>void;
}){
  const stateClass=item.watched?'is-watched':item.isNext?'is-next':'is-locked';
  const orderText=String(item.orderNumber).padStart(2,'0');
  const leftLine=prevWatched&&item.watched?' is-done':prevWatched&&item.isNext?' is-leading':'';
  const rightLine=item.watched&&nextWatched?' is-done':item.watched&&nextIsUpNext?' is-leading':'';
  const subtitle=entrySubtitle(item);

  return <div className={`ach-film ${stateClass}`} data-order={item.orderNumber}>
    <div className="ach-step-track">
      {prevWatched!==undefined&&<span className={`ach-step-line is-left${leftLine}`} aria-hidden="true"/>}
      {nextWatched!==undefined&&<span className={`ach-step-line is-right${rightLine}`} aria-hidden="true"/>}
      <button
        type="button"
        className={`ach-node ${stateClass}`}
        aria-pressed={item.watched}
        aria-label={`#${item.orderNumber} ${item.entry.title}: mark as ${item.watched?'unwatched':'watched'}`}
        title={item.watched?'Watched · click to unmark':`Mark #${item.orderNumber} watched`}
        onClick={()=>onToggleWatched(item)}
      >
        {item.watched?<Check size={12} strokeWidth={3.2} aria-hidden="true"/>:item.orderNumber}
      </button>
    </div>

    <div className="ach-film-card">
      <button type="button" className="ach-poster-btn" onClick={()=>onOpen(item.meta)} aria-label={`Open #${item.orderNumber} ${item.entry.title} (${item.entry.year})`}>
        <span className="ach-poster-art" style={{'--tint':item.entry.tint} as CSSProperties}>
          <PosterImage meta={item.meta}/>
          <span className="ach-poster-fallback" aria-hidden="true">
            <Film size={20}/>
            <strong>{item.entry.shortTitle}</strong>
          </span>
        </span>
        <span className="ach-poster-shade" aria-hidden="true"/>
        <span className="ach-order-tag">#{orderText}</span>
        {item.entry.type==='series'&&<span className="ach-type-tag">Series</span>}
        {item.isNext&&!item.watched&&<span className="ach-next-badge">Next</span>}
        {item.inProgressPercent!==undefined&&<span className="ach-poster-progress" aria-hidden="true"><span style={{width:`${item.inProgressPercent}%`}}/></span>}
      </button>

      <button
        type="button"
        className={`ach-poster-check${item.watched?' is-watched':''}`}
        aria-pressed={item.watched}
        aria-label={item.watched?`Mark ${item.entry.title} as unwatched`:`Mark ${item.entry.title} as watched`}
        title={item.watched?'Mark unwatched':'Mark watched'}
        onClick={()=>onToggleWatched(item)}
      >
        <Check size={14} strokeWidth={3} aria-hidden="true"/>
      </button>

      <div className="ach-film-caption">
        <strong title={item.entry.title}>{item.entry.shortTitle}</strong>
        <small>{subtitle}</small>
      </div>
    </div>
  </div>;
}

function TimelineUniverseCard({
  item,
  orderMode,
  justUnlockedIds,
  onOrderChange,
  onOpenTitle,
  onToggleWatched,
  onInspect,
}:{
  item:SeriesAchievementProgress;
  orderMode:AchievementOrderMode;
  justUnlockedIds:Set<string>;
  onOrderChange:(mode:AchievementOrderMode)=>void;
  onOpenTitle:(meta:Meta)=>void;
  onToggleWatched:(entry:AchievementEntryProgress)=>void;
  onInspect:(subId?:string)=>void;
}){
  const railRef=useRef<HTMLDivElement>(null);
  const [selectedSubId,setSelectedSubId]=useState<string>();
  const {series,entries,subAchievements,unlockedSubCount,totalSubCount,watchedCount,totalCount,percent,status,unlocked,unlockedAt,nextEntry,watchedSeconds,totalSeconds,backdropMeta}=item;

  const selectedSub=useMemo(
    ()=>selectedSubId?subAchievements.find(sub=>sub.definition.id===selectedSubId):undefined,
    [subAchievements,selectedSubId],
  );
  const railEntries=selectedSub?selectedSub.entries:entries;
  const railNext=selectedSub?selectedSub.nextEntry:nextEntry;

  const remaining=totalCount-watchedCount;
  const scrollRail=(direction:-1|1)=>{railRef.current?.scrollBy({left:direction*560,behavior:'smooth'});};
  const jumpToNext=()=>{
    if(!railNext||!railRef.current)return;
    const node=railRef.current.querySelector<HTMLElement>(`[data-order="${railNext.orderNumber}"]`);
    node?.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});
  };

  return <article className={`ach-card is-${status}`}>
    <div className="ach-card-backdrop" aria-hidden="true">
      <ArtImage sources={[...backdropSources(backdropMeta,'medium'),...posterSources(backdropMeta)]}/>
    </div>

    <div className="ach-card-inner">
      <div className="ach-card-head">
        <div className="ach-card-identity">
          <Medallion crest={series.crest} status={status} grand justUnlocked={justUnlockedIds.has(series.id)}/>
          <div className="ach-card-titles">
            <div className="ach-grand-kicker">
              <Crown size={12} aria-hidden="true"/>
              Grand Achievement · {series.achievementName}
            </div>
            <div className="ach-card-title-row">
              <h2>{series.title}</h2>
              {unlocked
                ?<span className="ach-pill is-grand-unlocked"><Crown size={12} strokeWidth={2.5} aria-hidden="true"/>Grand Unlocked{unlockedAt?` · ${formatShortDate(unlockedAt)}`:''}</span>
                :watchedCount>0
                  ?<span className="ach-pill is-progress">{totalSubCount?`${unlockedSubCount}/${totalSubCount} crests · `:''}{remaining} {remaining===1?'title':'titles'} left</span>
                  :<span className="ach-pill is-locked">{totalSubCount?`0/${totalSubCount} crests`:`${totalCount} titles`}</span>}
            </div>
            <div className="ach-card-meta">
              <span>{series.era}</span>
              <span aria-hidden="true">·</span>
              <span>{watchedSeconds?formatWatchTime(watchedSeconds):'0m'} / {formatWatchTime(totalSeconds)}</span>
            </div>
          </div>
        </div>

        <div className="ach-card-actions">
          {series.supportsOrderToggle&&<OrderToggle
            label={`${series.title} viewing order`}
            labels={series.orderLabels??{story:'Chronological',release:'Release order'}}
            mode={orderMode}
            onChange={onOrderChange}
          />}
          {railNext
            ?<button type="button" className="button primary ach-action-primary" onClick={()=>onOpenTitle(railNext.meta)}>
              <Play size={15} fill="currentColor" aria-hidden="true"/>
              {railNext.orderNumber===1&&!(selectedSub?selectedSub.watchedCount:watchedCount)?'Start #1':`Watch #${railNext.orderNumber}`}
            </button>
            :<button type="button" className="button secondary ach-action-secondary" onClick={()=>onInspect(selectedSub?.definition.id)}>
              <Trophy size={15} aria-hidden="true"/>
              View achievement
            </button>}
          <button type="button" className="button secondary ach-action-secondary" onClick={()=>onInspect(selectedSub?.definition.id)} aria-label={`Open ${selectedSub?selectedSub.definition.title:series.title} checklist`}>
            <ListVideo size={15} aria-hidden="true"/>
            Checklist
          </button>
        </div>
      </div>

      <div className="ach-meter">
        <div className="ach-meter-track" role="progressbar" aria-label={`${series.title} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{width:`${percent}%`}}/>
        </div>
        {railNext&&railNext.orderNumber>4&&<button type="button" className="ach-jump-next" onClick={jumpToNext}>
          Jump to #{railNext.orderNumber}
        </button>}
        <span className="ach-meter-label">{watchedCount} of {totalCount} · {percent}%</span>
      </div>

      {subAchievements.length>0&&<div className="ach-milestones">
        <div className="ach-milestones-head">
          <div className="ach-milestones-label">
            <h3>Milestones</h3>
            <span>{unlockedSubCount} of {totalSubCount} unlocked · select a crest to focus its timeline</span>
          </div>
          {selectedSub&&<div className="ach-milestones-controls">
            <button type="button" className="ach-inline-btn" onClick={()=>onInspect(selectedSub.definition.id)}>
              <ListVideo size={13} aria-hidden="true"/>
              {selectedSub.definition.title} checklist
            </button>
            <button type="button" className="ach-inline-btn is-accent" onClick={()=>setSelectedSubId(undefined)}>
              Full timeline ({totalCount})
            </button>
          </div>}
        </div>

        <div className="ach-milestones-grid">
          {subAchievements.map(sub=>{
            const active=selectedSubId===sub.definition.id;
            return <button
              key={sub.definition.id}
              type="button"
              aria-pressed={active}
              className={`ach-milestone${sub.unlocked?' is-unlocked':''}${active?' is-selected':''}`}
              onClick={()=>{
                setSelectedSubId(current=>current===sub.definition.id?undefined:sub.definition.id);
                railRef.current?.scrollTo({left:0,behavior:'smooth'});
              }}
            >
              <Medallion crest={sub.definition.crest} status={sub.status} size="sm" justUnlocked={justUnlockedIds.has(sub.definition.id)}/>
              <span className="ach-milestone-info">
                <span className="ach-milestone-top">
                  <strong>{sub.definition.title}</strong>
                  <small>{sub.unlocked&&<Check size={11} strokeWidth={3} aria-hidden="true"/>}{sub.watchedCount}/{sub.totalCount}</small>
                </span>
                <span>{sub.definition.achievementName}</span>
                <span className="ach-milestone-bar"><i style={{width:`${sub.percent}%`}}/></span>
              </span>
            </button>;
          })}
        </div>
      </div>}

      {selectedSub&&<div className="ach-rail-banner">
        <div className="ach-rail-banner-text">
          <strong>{selectedSub.definition.title}</strong>
          <span>{selectedSub.definition.achievementName} · {selectedSub.watchedCount} of {selectedSub.totalCount} watched ({selectedSub.percent}%)</span>
        </div>
        <button type="button" className="ach-inline-btn" onClick={()=>setSelectedSubId(undefined)}>
          <X size={13} aria-hidden="true"/>
          Clear focus
        </button>
      </div>}

      <div className="ach-rail-wrap">
        {railEntries.length>4&&<>
          <button type="button" className="ach-rail-arrow is-left" aria-label={`Scroll ${selectedSub?selectedSub.definition.title:series.title} left`} onClick={()=>scrollRail(-1)}>
            <ChevronLeft size={18}/>
          </button>
          <button type="button" className="ach-rail-arrow is-right" aria-label={`Scroll ${selectedSub?selectedSub.definition.title:series.title} right`} onClick={()=>scrollRail(1)}>
            <ChevronRight size={18}/>
          </button>
        </>}
        <div className="ach-rail" ref={railRef}>
          {railEntries.map((entry,index)=><FilmTile
            key={(selectedSub?selectedSub.definition.id+':':'')+entry.entry.type+':'+entry.entry.id}
            item={entry}
            prevWatched={index>0?railEntries[index-1].watched:undefined}
            nextWatched={index<railEntries.length-1?railEntries[index+1].watched:undefined}
            nextIsUpNext={index<railEntries.length-1&&railEntries[index+1].isNext}
            onOpen={onOpenTitle}
            onToggleWatched={onToggleWatched}
          />)}
        </div>
      </div>
    </div>
  </article>;
}

function CompactUniverseCard({
  item,
  justUnlockedIds,
  onOpenTitle,
  onInspect,
}:{
  item:SeriesAchievementProgress;
  justUnlockedIds:Set<string>;
  onOpenTitle:(meta:Meta)=>void;
  onInspect:(subId?:string)=>void;
}){
  const {series,subAchievements,unlockedSubCount,totalSubCount,watchedCount,totalCount,percent,status,unlocked,unlockedAt,nextEntry,totalSeconds,backdropMeta}=item;
  return <article className={`ach-card is-compact is-${status}`}>
    <div className="ach-card-backdrop" aria-hidden="true">
      <ArtImage sources={[...backdropSources(backdropMeta,'small'),...posterSources(backdropMeta)]}/>
    </div>

    <div className="ach-card-inner">
      <div className="ach-compact-head">
        <Medallion crest={series.crest} status={status} size="sm" grand justUnlocked={justUnlockedIds.has(series.id)}/>
        <div className="ach-card-titles" style={{flex:1}}>
          <div className="ach-grand-kicker"><Crown size={11} aria-hidden="true"/>{series.achievementName}</div>
          <div className="ach-card-title-row" style={{justifyContent:'space-between'}}>
            <h2>{series.title}</h2>
            {unlocked
              ?<span className="ach-pill is-grand-unlocked"><Crown size={11} strokeWidth={2.5} aria-hidden="true"/>Grand Unlocked</span>
              :<span className="ach-pill is-progress">{totalSubCount?`${unlockedSubCount}/${totalSubCount} crests`:`${watchedCount}/${totalCount}`}</span>}
          </div>
          <div className="ach-card-meta">
            <span>{series.era}</span>
            <span aria-hidden="true">·</span>
            <span>{watchedCount}/{totalCount} titles</span>
            <span aria-hidden="true">·</span>
            <span>{formatWatchTime(totalSeconds)}</span>
          </div>
        </div>
      </div>

      {subAchievements.length>0&&<div className="ach-compact-pills">
        {subAchievements.map(sub=><button
          key={sub.definition.id}
          type="button"
          className={`ach-compact-pill${sub.unlocked?' is-unlocked':''}`}
          onClick={()=>onInspect(sub.definition.id)}
          title={`${sub.definition.title} — ${sub.definition.achievementName} (${sub.watchedCount}/${sub.totalCount})`}
        >
          {sub.unlocked&&<Check size={11} strokeWidth={3} aria-hidden="true"/>}
          {sub.definition.title}
          <span>{sub.watchedCount}/{sub.totalCount}</span>
        </button>)}
      </div>}

      <div className="ach-compact-stepper">
        <div className="ach-meter-track" role="progressbar" aria-label={`${series.title} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{width:`${percent}%`}}/>
        </div>
        <div className="ach-stepper-caption">
          <span>{nextEntry?`Next in order: #${nextEntry.orderNumber} ${nextEntry.entry.shortTitle}`:`All ${totalCount} titles watched`}</span>
          <b>{percent}%</b>
        </div>
      </div>

      <div className="ach-compact-footer">
        {nextEntry
          ?<button type="button" className="button primary ach-action-primary" onClick={()=>onOpenTitle(nextEntry.meta)}>
            <Play size={14} fill="currentColor" aria-hidden="true"/>
            {watchedCount===0?'Start #1':`Watch #${nextEntry.orderNumber}`}
          </button>
          :<span className="ach-compact-done">{unlockedAt?`Completed ${formatShortDate(unlockedAt)}`:'Grand Achievement unlocked'}</span>}
        <button type="button" className="button secondary ach-action-secondary" onClick={()=>onInspect(undefined)}>
          Full order
          <ChevronRight size={15} aria-hidden="true"/>
        </button>
      </div>
    </div>
  </article>;
}

function SeriesChecklistDialog({
  universe,
  sub,
  orderMode,
  onOrderChange,
  onClose,
  onOpenTitle,
  onToggleWatched,
  onCatchUp,
}:{
  universe?:SeriesAchievementProgress;
  sub?:SubAchievementProgress;
  orderMode:AchievementOrderMode;
  onOrderChange:(mode:AchievementOrderMode)=>void;
  onClose:()=>void;
  onOpenTitle:(meta:Meta)=>void;
  onToggleWatched:(entry:AchievementEntryProgress)=>void;
  onCatchUp:(title:string,entries:AchievementEntryProgress[],throughIndex:number)=>void;
}){
  const dialogRef=useRef<HTMLDialogElement>(null);
  const open=Boolean(universe);

  useEffect(()=>{
    const dialog=dialogRef.current;
    if(!dialog)return;
    if(open){
      if(!dialog.open)dialog.showModal();
      setToastContainer(dialog);
    }else{
      if(dialog.open)dialog.close();
      setToastContainer(null);
    }
    return()=>{setToastContainer(null);};
  },[open]);

  if(!universe)return <dialog ref={dialogRef} className="ach-dialog" aria-hidden="true"/>;

  const isGrand=!sub;
  const title=sub?sub.definition.title:universe.series.title;
  const achievementName=sub?sub.definition.achievementName:universe.series.achievementName;
  const subtitle=sub?sub.definition.subtitle:universe.series.subtitle;
  const crest=sub?sub.definition.crest:universe.series.crest;
  const entries=sub?sub.entries:universe.entries;
  const watchedCount=sub?sub.watchedCount:universe.watchedCount;
  const totalCount=sub?sub.totalCount:universe.totalCount;
  const percent=sub?sub.percent:universe.percent;
  const status=sub?sub.status:universe.status;
  const watchedSeconds=sub?sub.watchedSeconds:universe.watchedSeconds;
  const totalSeconds=sub?sub.totalSeconds:universe.totalSeconds;
  const backdropMeta=(sub?sub.nextEntry?.meta??sub.entries[sub.entries.length-1]?.meta:universe.backdropMeta)??universe.backdropMeta;

  return <dialog
    ref={dialogRef}
    className="ach-dialog"
    aria-labelledby="ach-dialog-title"
    onCancel={event=>{event.preventDefault();onClose();}}
    onClick={event=>{if(event.target===event.currentTarget)onClose();}}
  >
    <div className="ach-dialog-bar">
      <div className="ach-dialog-bar-title">
        <strong id="ach-dialog-title">{title}</strong>
        <span>{watchedCount} / {totalCount} watched</span>
      </div>
      <button type="button" className="icon-button" aria-label="Close checklist" onClick={onClose}>
        <X size={18}/>
      </button>
    </div>

    <div className="ach-dialog-banner">
      <div className="ach-dialog-banner-art" aria-hidden="true">
        <ArtImage sources={[...backdropSources(backdropMeta,'medium'),...posterSources(backdropMeta)]}/>
      </div>
      <div className="ach-dialog-banner-row">
        <Medallion crest={crest} status={status} size="lg" grand={isGrand}/>
        <div className="ach-dialog-banner-info">
          <div className="ach-dialog-kicker">{isGrand?'Grand Achievement':`${universe.series.title} · Milestone`}</div>
          <h2>{achievementName}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="ach-dialog-score">
          <strong>{percent}%</strong>
          <span>{watchedSeconds?formatWatchTime(watchedSeconds):'0m'} / {formatWatchTime(totalSeconds)}</span>
        </div>
      </div>

      <div className="ach-dialog-progress" aria-hidden="true"><span style={{width:percent+'%'}}/></div>
      {universe.series.supportsOrderToggle&&<div className="ach-dialog-order-row">
        <span>Viewing order</span>
        <OrderToggle
          label={`${title} viewing order`}
          labels={universe.series.orderLabels??{story:'Chronological',release:'Release order'}}
          mode={orderMode}
          onChange={onOrderChange}
        />
      </div>}
    </div>

    <div className="ach-checklist">
      {entries.map((entry,index)=>{
        const unwatchedBefore=index>0&&entries.slice(0,index).some(row=>!row.watched);
        const stateClass=entry.watched?'is-watched':entry.isNext?'is-next':'is-locked';
        const isSeries=entry.entry.type==='series';
        const epTotal=entry.episodesTotal??entry.entry.episodes;
        return <div key={entry.entry.type+':'+entry.entry.id} className={`ach-check-row ${stateClass}`}>
          <span className="ach-check-num">{String(entry.orderNumber).padStart(2,'0')}</span>
          <span className="ach-check-thumb" aria-hidden="true">
            <PosterImage meta={entry.meta}/>
          </span>
          <div className="ach-check-info">
            <div className="ach-check-title">
              <button type="button" onClick={()=>{onClose();onOpenTitle(entry.meta);}}>{entry.entry.title}</button>
              {isSeries&&<span className="ach-check-kind">Series</span>}
              {entry.isNext&&!entry.watched&&<span className="ach-pill is-unlocked">Up next</span>}
            </div>
            <div className="ach-check-meta">
              {entry.entry.year} · {isSeries?(epTotal?`${epTotal} ep`:'Series'):formatWatchTime(entry.entry.runtimeMinutes*60)} · IMDb {entry.entry.imdbRating}
              {!entry.watched&&isSeries&&entry.episodesWatched&&epTotal?` · ${entry.episodesWatched}/${epTotal} watched`:''}
              {entry.watched&&entry.watchedAt?` · Watched ${formatShortDate(entry.watchedAt)}`:''}
            </div>
          </div>

          <div className="ach-check-actions">
            {!entry.watched&&unwatchedBefore&&<button
              type="button"
              className="ach-catchup-btn"
              onClick={()=>onCatchUp(title,entries,index)}
            >
              Mark 1–{entry.orderNumber}
            </button>}
            <button type="button" className="ach-open-btn" onClick={()=>{onClose();onOpenTitle(entry.meta);}}>
              Open
            </button>
            <button
              type="button"
              className="ach-toggle-btn"
              aria-pressed={entry.watched}
              aria-label={`Mark ${entry.entry.title} as ${entry.watched?'unwatched':'watched'}`}
              onClick={()=>onToggleWatched(entry)}
            >
              <span className="ach-toggle-circle" aria-hidden="true">
                <Check size={14} strokeWidth={3}/>
              </span>
            </button>
          </div>
        </div>;
      })}
    </div>
  </dialog>;
}

export default function Achievements({
  history,
  titles,
  onOpen,
  onToggleWatched,
  initialCount,onExpand,
  searchQuery='',
  onSearchChange,
}:{
  history:ProgressMap;
  titles:Meta[];
  onOpen:(meta:Meta)=>void;
  onToggleWatched?:(meta:Meta)=>void|Promise<void>;
  initialCount?:number;onExpand?:(count:number)=>void;
  searchQuery?:string;
  onSearchChange?:(value:string)=>void;
}){
  const shelfRef=useRef<HTMLDivElement>(null);
  const [prefs,setPrefs]=useState(loadAchievementPrefs);
  const [sort,setSort]=useState('progress');
  const [category,setCategory]=useState<CategoryFilter>('all');
  const [filter,setFilter]=useState<FilterKind>('all');
  const [activeUniverseId,setActiveUniverseId]=useState<string>();
  const [checklistTarget,setChecklistTarget]=useState<ChecklistTarget>();
  const [justUnlockedIds,setJustUnlockedIds]=useState<Set<string>>(()=>new Set());

  const updateLayout=(layout:AchievementLayout)=>{
    setPrefs(previous=>{
      const next={...previous,layout};
      saveAchievementPrefs(next);
      return next;
    });
  };
  const updateOrderMode=(seriesId:string,mode:AchievementOrderMode)=>{
    setPrefs(previous=>{
      const next={...previous,orderModes:{...previous.orderModes,[seriesId]:mode}};
      saveAchievementPrefs(next);
      return next;
    });
  };

  const summary=useMemo(()=>achievementsSummary(history,titles,prefs.orderModes),[history,titles,prefs.orderModes]);
  const query=searchQuery.trim().toLocaleLowerCase();

  const sorted=useMemo(()=>{
    const items=[...summary.items];
    if(sort==='title')return items.sort((a,b)=>a.series.title.localeCompare(b.series.title));
    if(sort==='progress')return items.sort((a,b)=>Number(b.status==='in-progress')-Number(a.status==='in-progress')||b.percent-a.percent);
    if(sort==='recent')return items.sort((a,b)=>(b.unlockedAt??0)-(a.unlockedAt??0));
    return items;
  },[summary,sort]);
  const categoryScoped=useMemo(
    ()=>category==='all'?sorted:sorted.filter(item=>item.series.category===category),
    [sorted,category],
  );

  const visible=useMemo(()=>categoryScoped.filter(item=>{
    if(activeUniverseId&&item.series.id!==activeUniverseId)return false;
    if(filter!=='all'&&item.status!==filter)return false;
    if(!query)return true;
    return item.series.title.toLocaleLowerCase().includes(query)
      ||item.series.achievementName.toLocaleLowerCase().includes(query)
      ||item.subAchievements.some(sub=>sub.definition.title.toLocaleLowerCase().includes(query)||sub.definition.achievementName.toLocaleLowerCase().includes(query))
      ||item.entries.some(entry=>entry.entry.title.toLocaleLowerCase().includes(query));
  }),[categoryScoped,activeUniverseId,filter,query]);

  const activeModalUniverse=useMemo(
    ()=>checklistTarget?summary.items.find(item=>item.series.id===checklistTarget.universeId):undefined,
    [summary.items,checklistTarget],
  );
  const activeModalSub=useMemo(
    ()=>activeModalUniverse&&checklistTarget?.subId
      ?activeModalUniverse.subAchievements.find(sub=>sub.definition.id===checklistTarget.subId)
      :undefined,
    [activeModalUniverse,checklistTarget],
  );

  const pulseUnlocked=(unlocked:UnlockedAchievementNotice[])=>{
    if(!unlocked.length)return;
    const ids=unlocked.map(u=>u.id);
    setJustUnlockedIds(previous=>new Set([...previous,...ids]));
    setTimeout(()=>{
      setJustUnlockedIds(previous=>{
        const next=new Set(previous);
        for(const id of ids)next.delete(id);
        return next;
      });
    },1000);
  };

  const toggleEntryWatched=(item:AchievementEntryProgress)=>{
    if(item.entry.type==='series'&&onToggleWatched){
      const unlockedNow=!item.watched?newlyUnlockedAchievements(history,[item.entry.id],titles):[];
      pulseUnlocked(unlockedNow);
      void onToggleWatched(item.meta);
      return;
    }
    const key=progressKey(item.entry.type,item.entry.id);
    const nextWatched=!item.watched;
    const before={[key]:savedProgress(key)};
    const unlockedNow=nextWatched?newlyUnlockedAchievements(history,[item.entry.id],titles):[];
    const target:WatchTarget={key,titleKey:key,videoId:item.entry.id};
    if(!setWatched([target],nextWatched))return watchSaveError();
    if(unlockedNow.length){
      pulseUnlocked(unlockedNow);
      notify(formatUnlockToast(unlockedNow),()=>{if(!restoreProgress(before))watchSaveError();});
    }else{
      notify(`${item.entry.title} marked as ${nextWatched?'watched':'unwatched'}`,()=>{if(!restoreProgress(before))watchSaveError();});
    }
  };

  const catchUpEntries=(label:string,entries:AchievementEntryProgress[],throughIndex:number)=>{
    const targets:WatchTarget[]=[];
    const addingIds:string[]=[];
    for(let i=0;i<=throughIndex;i++){
      const row=entries[i];
      if(row.watched)continue;
      addingIds.push(row.entry.id);
      const titleKey=progressKey(row.entry.type,row.entry.id);
      if(row.entry.type==='series'){
        const episodes=(row.meta.videos??[]).filter(v=>v.episode!=null);
        const regular=episodes.filter(v=>v.season!==0);
        const pool=regular.length?regular:episodes;
        const released=releasedEpisodes([...pool].sort(episodeOrder),Date.now(),row.meta.metadataPartial);
        const list=released.length?released:pool;
        if(list.length){
          for(const video of list){
            const key=progressKey('series',video.id);
            if(!history[key]?.completed){
              targets.push({key,titleKey,videoId:video.id,episodeLabel:episodeLabel(row.meta,video)});
            }
          }
          continue;
        }
      }
      targets.push({key:titleKey,titleKey,videoId:row.entry.id});
    }
    if(!targets.length)return;
    const before=Object.fromEntries(targets.map(target=>[target.key,history[target.key]]));
    const unlockedNow=newlyUnlockedAchievements(history,addingIds,titles);
    if(!setWatched(targets,true))return watchSaveError();
    if(unlockedNow.length){
      pulseUnlocked(unlockedNow);
      notify(formatUnlockToast(unlockedNow),()=>{if(!restoreProgress(before))watchSaveError();});
    }else{
      notify(`Marked ${addingIds.length} ${addingIds.length===1?'title':'titles'} watched in ${label}`,()=>{if(!restoreProgress(before))watchSaveError();});
    }
  };

  const goal=useMemo(()=>nextAchievement(visible),[visible]);
  const heroBackdrop=goal?.next.meta??summary.lastWatched?.entry.meta;
  const goalName=goal?.sub?.achievementName??goal?.item.series.achievementName;
  const ringRadius=22;
  const ringCircumference=2*Math.PI*ringRadius;
  const ringOffset=ringCircumference*(1-summary.overallPercent/100);

  const universeCount=summary.items.filter(i=>i.series.category==='universe').length;
  const sagaCount=summary.items.filter(i=>i.series.category==='saga').length;
  const scopedInProgress=categoryScoped.filter(i=>i.status==='in-progress').length;
  const scopedUnlocked=categoryScoped.filter(i=>i.status==='unlocked').length;
  const scopedLocked=categoryScoped.filter(i=>i.status==='locked').length;

  const categoryButtons:{id:CategoryFilter;label:string;count:number}[]=[
    {id:'all',label:'All',count:summary.totalSeries},
    {id:'universe',label:'Universes',count:universeCount},
    {id:'saga',label:'Sagas',count:sagaCount},
  ];
  const filterButtons:{id:FilterKind;label:string;count:number}[]=[
    {id:'all',label:'Any status',count:categoryScoped.length},
    {id:'in-progress',label:'In progress',count:scopedInProgress},
    {id:'unlocked',label:'Unlocked',count:scopedUnlocked},
    {id:'locked',label:'Not started',count:scopedLocked},
  ];

  const scrollShelf=(direction:-1|1)=>{shelfRef.current?.scrollBy({left:direction*640,behavior:'smooth'});};

  return <section className="achievements-page">
    <div className="achievements-header">
      <div className="section-intro">
        <h1>Achievements</h1>
      </div>
      <select aria-label="Sort achievements" value={sort} onChange={event=>setSort(event.target.value)}>
        <option value="progress">In progress first</option>
        <option value="recent">Recently unlocked</option>
        <option value="title">Title A–Z</option>
        <option value="original">Collection order</option>
      </select>
    </div>

    <section className="ach-hero" aria-label="Achievements overview">
      {heroBackdrop&&<div className="ach-hero-art" aria-hidden="true">
        <ArtImage sources={[...backdropSources(heroBackdrop,'medium'),...posterSources(heroBackdrop)]} loading="eager"/>
      </div>}
      <div className="ach-hero-lead">
        <span><Sparkles size={15} aria-hidden="true"/>{goal?(goal.active?'Next milestone':'Start a collection'):'Trophy collection'}</span>
        {goal?<><h2>{goalName}</h2>
          <p>{goal.sub?.title??goal.item.series.title} · {goal.remaining} {goal.remaining===1?'title':'titles'} left</p>
          <div className="ach-goal-actions">
            <button type="button" className="button primary" onClick={()=>onOpen(goal.next.meta)}>
              <Play size={16} fill="currentColor"/><span>{goal.next.entry.title}</span>
            </button>
            <button type="button" className="button secondary" onClick={()=>setChecklistTarget({universeId:goal.item.series.id,subId:goal.sub?.id})}>
              <ListVideo size={17}/>Checklist
            </button>
          </div></>:<h2>{summary.totalUnlockedCrests===summary.totalCrests?'All achievements unlocked':summary.totalUnlockedCrests+' of '+summary.totalCrests+' crests unlocked'}</h2>}
      </div>
      <div className="ach-hero-ring">
        <div className="ach-ring-wrap">
          <svg viewBox="0 0 56 56" aria-hidden="true">
            <circle className="ach-ring-track" cx="28" cy="28" r={ringRadius}/>
            <circle className="ach-ring-fill" cx="28" cy="28" r={ringRadius} stroke="currentColor" strokeDasharray={ringCircumference} strokeDashoffset={ringOffset}/>
          </svg>
          <span>{summary.overallPercent}%</span>
        </div>
        <div className="ach-ring-meta">
          <strong>{summary.totalUnlockedCrests} of {summary.totalCrests} crests</strong>
          <span>{summary.watchedEntries} of {summary.totalEntries} titles watched</span>
        </div>
      </div>

      <div className="ach-hero-stats">
        <article className={`ach-stat${summary.unlockedCount>0?' is-gold':''}`}>
          <span><Crown size={14} aria-hidden="true"/>Grand achievements</span>
          <strong>{summary.unlockedCount}<small>/ {summary.totalSeries}</small></strong>
        </article>
        <article className={`ach-stat${summary.unlockedMilestones>0?' is-gold':''}`}>
          <span><Trophy size={14} aria-hidden="true"/>Milestone crests</span>
          <strong>{summary.unlockedMilestones}<small>/ {summary.totalMilestones}</small></strong>
        </article>
        <article className="ach-stat">
          <span>In progress</span>
          <strong>{summary.inProgressCount}</strong>
        </article>
        <article className="ach-stat">
          <span>Watch time</span>
          <strong>{summary.watchedSeconds?formatWatchTime(summary.watchedSeconds):'0m'}</strong>
        </article>
      </div>
    </section>

    <div className="ach-shelf-wrap">
      <button type="button" className="ach-shelf-arrow is-left" aria-label="Scroll trophy shelf left" onClick={()=>scrollShelf(-1)}>
        <ChevronLeft size={18}/>
      </button>
      <button type="button" className="ach-shelf-arrow is-right" aria-label="Scroll trophy shelf right" onClick={()=>scrollShelf(1)}>
        <ChevronRight size={18}/>
      </button>
      <div className="ach-shelf" ref={shelfRef} role="group" aria-label="Quick select a universe or saga">
        {sorted.map(item=>{
          const selected=activeUniverseId===item.series.id;
          return <button
            key={item.series.id}
            type="button"
            aria-pressed={selected}
            className={`ach-trophy-chip${item.unlocked?' is-unlocked':''}${selected?' is-active':''}`}
            onClick={()=>{
              onSearchChange?.('');
              setCategory('all');
              setFilter('all');
              setActiveUniverseId(current=>current===item.series.id?undefined:item.series.id);
            }}
          >
            <Medallion crest={item.series.crest} status={item.status} size="sm" grand justUnlocked={justUnlockedIds.has(item.series.id)}/>
            <span className="ach-trophy-info">
              <strong>{item.series.title}</strong>
              <span>{item.totalSubCount?`${item.unlockedSubCount}/${item.totalSubCount} crests · `:''}{item.series.achievementName}</span>
              <span className="ach-trophy-meter">
                <i aria-hidden="true"><b style={{width:`${item.percent}%`}}/></i>
                <small>{item.watchedCount}/{item.totalCount}</small>
              </span>
            </span>
          </button>;
        })}
      </div>
    </div>

    <div className="ach-toolbar">
      <div className="ach-toolbar-left">
        <div className="ach-segmented" role="group" aria-label="Filter by collection type">
          {categoryButtons.map(btn=><button
            key={btn.id}
            type="button"
            aria-pressed={category===btn.id&&!activeUniverseId}
            onClick={()=>{setCategory(btn.id);setActiveUniverseId(undefined);}}
          >
            {btn.label}
            <span>{btn.count}</span>
          </button>)}
        </div>

        <div className="ach-segmented" role="group" aria-label="Filter by completion status">
          {filterButtons.map(btn=><button
            key={btn.id}
            type="button"
            aria-pressed={filter===btn.id&&!activeUniverseId}
            onClick={()=>{setFilter(btn.id);setActiveUniverseId(undefined);}}
          >
            {btn.label}
            <span>{btn.count}</span>
          </button>)}
        </div>

        {activeUniverseId&&<button type="button" className="ach-inline-btn is-accent" onClick={()=>setActiveUniverseId(undefined)}>
          <X size={13} aria-hidden="true"/>
          Showing 1 · Show all
        </button>}
      </div>

      <div className="ach-segmented" role="group" aria-label="Achievement layout">
        <button type="button" aria-pressed={prefs.layout==='timelines'} onClick={()=>updateLayout('timelines')}>
          <Rows3 size={15} aria-hidden="true"/>
          Ordered timelines
        </button>
        <button type="button" aria-pressed={prefs.layout==='compact'} onClick={()=>updateLayout('compact')}>
          <LayoutGrid size={15} aria-hidden="true"/>
          Compact cards
        </button>
      </div>
    </div>

    {visible.length
      ?prefs.layout==='compact'
        ?<div className="ach-grid">
          <ProgressiveList key={category+filter+query+sort} items={visible} step={8} initial={initialCount} onExpand={onExpand} label="Show more collections">{item=><CompactUniverseCard
            key={item.series.id}
            item={item}
            justUnlockedIds={justUnlockedIds}
            onOpenTitle={onOpen}
            onInspect={subId=>setChecklistTarget({universeId:item.series.id,subId})}
          />}</ProgressiveList>
        </div>
        :<div className="ach-list">
          <ProgressiveList key={category+filter+query+sort} items={visible} step={3} initial={initialCount} onExpand={onExpand} label="Show more timelines">{item=><TimelineUniverseCard
            key={item.series.id}
            item={item}
            orderMode={prefs.orderModes[item.series.id]??'story'}
            justUnlockedIds={justUnlockedIds}
            onOrderChange={mode=>updateOrderMode(item.series.id,mode)}
            onOpenTitle={onOpen}
            onToggleWatched={toggleEntryWatched}
            onInspect={subId=>setChecklistTarget({universeId:item.series.id,subId})}
          />}</ProgressiveList>
        </div>
      :<div className="ach-empty">
        {query?<Search size={26}/>:<Trophy size={26}/>}
        <h3>{query?'No matching universes or milestones':'Nothing in this filter yet'}</h3>
        <p>{query?'Try searching another franchise, character arc, movie, or show.':'Watch titles in a universe or switch back to All.'}</p>
        <button type="button" className="button secondary" onClick={()=>{setCategory('all');setFilter('all');setActiveUniverseId(undefined);onSearchChange?.('');}}>Show all</button>
      </div>}

    <SeriesChecklistDialog
      universe={activeModalUniverse}
      sub={activeModalSub}
      orderMode={activeModalUniverse?(prefs.orderModes[activeModalUniverse.series.id]??'story'):'story'}
      onOrderChange={mode=>{if(activeModalUniverse)updateOrderMode(activeModalUniverse.series.id,mode);}}
      onClose={()=>setChecklistTarget(undefined)}
      onOpenTitle={onOpen}
      onToggleWatched={toggleEntryWatched}
      onCatchUp={catchUpEntries}
    />
  </section>;
}
