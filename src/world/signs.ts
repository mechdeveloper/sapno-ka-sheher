import * as THREE from 'three';

export const sign = (txt: string, sub: string, bg: string, fg: string) => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 512, 128); g.fillStyle = fg; g.textAlign = 'center';
  g.font = '800 50px "Baloo 2", sans-serif'; g.fillText(txt, 256, 62);
  g.font = '600 30px "Baloo 2", sans-serif'; g.fillText(sub, 256, 106);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, color: 0xbbbbbb });
};
