// Wiring only: mounts the UI, starts the world and connects the two. The lead owns this file.
import './ui/styles.css';
import { mountUI } from './ui/hud';
import { initChat, openTalk, openShop, isChatOpen } from './ui/chat';
import { initButtons } from './ui/buttons';
import { initSound } from './audio/sound';
import { NPC_FALLBACKS } from './ai/fallbacks';
import { initWorld, cycleTime, toggleRain } from './world';
import { W, hooks } from './world/ctx';
import { installTestHooks } from './systems/testHooks';

mountUI();
initChat();
initButtons();
initSound();

hooks.openTalk = openTalk;
hooks.openShop = openShop;
hooks.isOpen = isChatOpen;

initWorld(NPC_FALLBACKS);

document.getElementById('timeBtn').addEventListener('click', cycleTime);
document.getElementById('rainBtn').addEventListener('click', toggleRain);
document.getElementById('talk').addEventListener('click', () => W.near && openTalk(W.near.userData.npc));

installTestHooks();
