// Wiring only: mounts the UI, starts the systems, net and world and connects them. The lead owns this file.
import { initUI, openTalk, openShop, isChatOpen } from './ui';
import { NPC_FALLBACKS } from './ai/fallbacks';
import { initWorld, toggleRain, isPerformanceMode } from './world';
import { W, hooks } from './world/ctx';
import { initSystems, resumeRoom } from './systems';
import { getState } from './systems/state';
import { initNet } from './net/client';
import { installTestHooks } from './systems/testHooks';

// Order matters: systems and net register their bus handlers before the UI can emit anything.
initSystems();
initNet();
initUI({ getState });
resumeRoom(); // after net and UI are up: a saved room entry for this clientId rejoins through the normal room.join path

hooks.openTalk = openTalk;
hooks.openShop = openShop;
hooks.isOpen = isChatOpen;

initWorld(NPC_FALLBACKS);
getState().performanceMode = isPerformanceMode();

// Time of day belongs to the game (solo) or the room, so #timeBtn has no click handler.
document.getElementById('rainBtn').addEventListener('click', toggleRain);
document.getElementById('talk').addEventListener('click', () => W.near && openTalk(W.near.userData.npc));

installTestHooks();
