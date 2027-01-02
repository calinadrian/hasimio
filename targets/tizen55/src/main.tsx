import React from 'react';
import { createRoot } from 'react-dom/client';
import Profiles from './Profiles';
import './controls.css';
import './interface-palette.css';
import './playback-palette.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><Profiles/></React.StrictMode>);
