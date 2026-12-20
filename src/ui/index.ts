// UI entry point. main.ts calls mountUI-free `initUI({ getState })` once, before initWorld.
import './styles.css';
import type { GameState } from '../types/GameState';
import { host } from './ctx';
import { mountUI, initHud } from './hud';
import { initChat, openTalk, openShop, isChatOpen } from './chat';
import { initButtons } from './buttons';
import { initTitle, openRoomSheet } from './title';
import { initCards, setChatAnchor, openPlayerCard } from './cards';
import { initPaper, openActionBox } from './paper';
import { initSound } from '../audio/sound';

export { openTalk, openShop, isChatOpen, setChatAnchor, openPlayerCard };

export function initUI(opts: { getState: () => GameState }) {
  host.getState = opts.getState;
  mountUI();
  initHud({ openRoom: openRoomSheet, openAction: openActionBox });
  initChat();
  initButtons();
  initCards();
  initPaper();
  initTitle();
  initSound(opts.getState);
}
