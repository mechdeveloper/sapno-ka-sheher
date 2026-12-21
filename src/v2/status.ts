import { HUD, PLACES, placeAt, TIME_LABEL } from './config';
import { getTime } from './timeOfDay';
import { drive } from './drive';
import { player } from './player';
import { game } from './state';

// Top-left status block (HTML): money, area name, time of day and on foot / driving, with the speed while driving.
// The DOM is written only when a string changes.
let elMoney: HTMLElement, elArea: HTMLElement, elMode: HTMLElement, elSpeed: HTMLElement;
let area = PLACES[PLACES.length - 1], lastMoney = '', lastArea = '', lastMode = '', lastSpeed = '';
export const hudText = { money: '', area: '', mode: '', speed: '', kmh: 0 };

export function mountStatus() {
  document.body.insertAdjacentHTML('beforeend',
    `<div id="v2-status"><div id="st-money"></div><div id="st-area"></div><div id="st-mode"></div><div id="st-speed" hidden></div></div>`);
  elMoney = document.getElementById('st-money')!; elArea = document.getElementById('st-area')!;
  elMode = document.getElementById('st-mode')!; elSpeed = document.getElementById('st-speed')!;
}

// the area changes only once the player is HUD.placeHyst metres inside the new one, so the name does not flicker on a boundary
export function currentArea(x: number) {
  const n = placeAt(x);
  if (n !== area && placeAt(x - HUD.placeHyst) === n && placeAt(x + HUD.placeHyst) === n) area = n;
  return area;
}

export function updateStatus() {
  const money = '₹' + game.money.toLocaleString('en-IN');
  const a = currentArea(player.x).en, t = TIME_LABEL[getTime()];
  const mode = t + ' · ' + (drive.active ? 'Driving' : 'On foot');
  const kmh = drive.active ? Math.round(Math.abs(drive.v) * 3.6) : 0, speed = drive.active ? kmh + ' km/h' : '';
  if (money !== lastMoney) { lastMoney = money; elMoney.textContent = money; }
  if (a !== lastArea) { lastArea = a; elArea.textContent = a; }
  if (mode !== lastMode) { lastMode = mode; elMode.textContent = mode; }
  if (speed !== lastSpeed) { lastSpeed = speed; elSpeed.textContent = speed; elSpeed.hidden = !speed; }
  hudText.money = money; hudText.area = a; hudText.mode = mode; hudText.speed = speed; hudText.kmh = kmh;
}
