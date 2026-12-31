import type {AchievementCrest} from './achievement-series';

export default function CrestIcon({crest}:{crest:AchievementCrest}){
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

