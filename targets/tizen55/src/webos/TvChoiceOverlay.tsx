import type {ReactNode,RefObject} from 'react';
import {createPortal} from 'react-dom';
import {isTizenStandalone} from './platform';

// Samsung choice menus use the same centered TV-sized panel as native select
// options. Portal to the actual HTML dialog top layer when present, rather
// than positioning below a trigger inside its clipped scrolling container.
// Other platforms retain the existing compact anchored menus and behavior.
export default function TvChoiceOverlay({trigger,title,children}:{trigger:RefObject<HTMLButtonElement|null>;title:string;children:ReactNode}){
  if(!isTizenStandalone)return <>{children}</>;
  const host=trigger.current?.closest('dialog')??document.body;
  return createPortal(<div className="tv-choice-overlay" role="dialog" aria-label={title} aria-modal="true"><div className="tv-choice-panel"><h3>{title}</h3>{children}</div></div>,host);
}
