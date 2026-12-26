// Everything that is drawn with a 2D canvas and shown on a surface of the room.
import { META, PJ, I } from "./content";

export function cnv(w, h){ const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }
function rr(g,x,y,w,h,r){ g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); }
const rng = (q) => () => (q = (q*9301+49297)%233280)/233280;

export const MON_W = 1280, MON_H = 720;
const K = MON_W/1024;                       // the drawings use a 1024 x 576 grid

export function drawCode(g, F){
  g.save(); g.scale(K, K); const W = 1024, H = 576;
  g.fillStyle = "#0c0e18"; g.fillRect(0,0,W,H);
  g.fillStyle = "#171a2a"; g.fillRect(0,0,W,52); g.fillRect(0,52,200,H-52);
  ["#ff5f57","#febc2e","#28c840"].forEach((c,i) => { g.fillStyle = c; g.beginPath(); g.arc(30+i*26,26,8,0,7); g.fill(); });
  g.font = `600 22px ${F.body}`;
  ["src","pages","projects","skills.ts","turgut.ts"].forEach((f,i) => { g.fillStyle = i===4 ? "#ffffff" : "#8a90a8"; g.fillText((i>1?"   ":"")+f, 24, 100+i*38); });
  const lines = [
    [["const ","#8b95ff"],["turgut ","#ffffff"],["= {","#8a90a8"]],
    [["  role: ","#8a90a8"],["\"full-stack developer\"","#ffd28a"],[",","#8a90a8"]],
    [["  stack: ","#8a90a8"],["[\"React\", \"Next.js\", \"Node.js\"]","#ffd28a"],[",","#8a90a8"]],
    [["  shipped: ","#8a90a8"],["[\"Project Cole\", \"Pabito\"]","#ffd28a"],[",","#8a90a8"]],
    [["  available: ","#8a90a8"],["true","#8b95ff"],[",","#8a90a8"]],
    [["};","#8a90a8"]],
    [["",""]],
    [["// click the monitor to see my projects","#5c637d"]]
  ];
  g.font = "600 29px ui-monospace, Menlo, Consolas, monospace";
  lines.forEach((ln,i) => {
    let x = 250; g.fillStyle = "#3b4058"; g.fillText(String(i+1), 222 - g.measureText(String(i+1)).width, 116+i*50);
    ln.forEach(([str,c]) => { g.fillStyle = c || "#fff"; g.fillText(str, x, 116+i*50); x += g.measureText(str).width; });
  });
  g.restore();
}

export function drawProject(g, F, lang, k, img){
  g.save(); g.scale(K, K); const W = 1024, H = 576;
  const m = META[k], p = PJ[lang][k];
  const url = (m.link||m.repo).replace(/^https?:\/\//,"").replace(/\?.*$/,"");
  if (img && img.complete && img.naturalWidth){
    g.fillStyle = "#16171d"; g.fillRect(0,0,W,H);
    ["#ff5f57","#febc2e","#28c840"].forEach((c,i) => { g.fillStyle = c; g.beginPath(); g.arc(30+i*26,30,8,0,7); g.fill(); });
    g.fillStyle = "#26283a"; rr(g,120,14,W-240,32,16); g.fill();
    g.fillStyle = "#c9cde0"; g.font = `600 18px ${F.body}`; g.textAlign = "center"; g.fillText(url, W/2, 36); g.textAlign = "start";
    const top = 60, bh = H - top, s = Math.max(W/img.naturalWidth, bh/img.naturalHeight), dw = img.naturalWidth*s, dh = img.naturalHeight*s;
    g.beginPath(); g.rect(0,top,W,bh); g.clip();
    g.imageSmoothingQuality = "high"; g.drawImage(img, (W-dw)/2, m.store ? top + (bh-dh)/2 : top, dw, dh); g.restore(); return;
  }
  // drawn stand-in when there is no screenshot
  const [bg,fg] = [["#0c0e18","#ffffff"],["#2b3bff","#ffffff"],["#f4f5f8","#0c0e18"]][k%3], r = rng(k*977+13);
  g.fillStyle = bg; g.fillRect(0,0,W,H);
  g.strokeStyle = fg; g.fillStyle = fg; g.globalAlpha = .55; g.lineWidth = 3;
  [36,62,88].forEach(x => { g.beginPath(); g.arc(x,36,8,0,7); g.stroke(); });
  g.font = `600 21px ${F.body}`; g.fillText(url, 120, 43);
  g.globalAlpha = .15; g.fillRect(0,72,W,2); g.globalAlpha = 1;
  let size = 88; g.font = `800 ${size}px ${F.display}`;
  while (g.measureText(p[0]).width > 930 && size > 40){ size -= 4; g.font = `800 ${size}px ${F.display}`; }
  g.fillText(p[0], 46, 180);
  g.globalAlpha = .7; g.font = `600 28px ${F.body}`; g.fillText(p[1], 48, 228);
  const cw = 298;
  for (let i=0;i<3;i++){
    const x = 46+i*(cw+18), y = 270;
    g.globalAlpha = .1; rr(g,x,y,cw,160,16); g.fill(); g.globalAlpha = .38;
    if (i===0){ g.lineWidth = 4; g.beginPath(); for (let s2=0;s2<=8;s2++){ const px = x+18+s2*(cw-36)/8, py = y+125-r()*85; s2?g.lineTo(px,py):g.moveTo(px,py);} g.stroke(); }
    else for (let l=0;l<4;l++){ rr(g,x+18,y+22+l*32,(cw-36)*(.45+r()*.55),13,6); g.fill(); }
  }
  g.font = `700 21px ${F.body}`; let tx = 46;
  m.tags.forEach(t => { const w = g.measureText(t).width+34; g.globalAlpha = .45; g.lineWidth = 2; rr(g,tx,470,w,46,23); g.stroke(); g.globalAlpha = .9; g.fillText(t,tx+17,500); tx += w+10; });
  g.restore();
}

export function drawPhone(g, F, lang){
  const W = 360, H = 768, t = I[lang];
  const grd = g.createLinearGradient(0,0,0,H); grd.addColorStop(0,"#2b3bff"); grd.addColorStop(1,"#0a0d2e");
  g.fillStyle = grd; g.fillRect(0,0,W,H);
  const d = new Date(); g.fillStyle = "#fff"; g.textAlign = "center";
  g.font = `700 96px ${F.body}`; g.fillText(String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"), W/2, 210);
  g.globalAlpha = .95; rr(g,22,320,W-44,190,26); g.fill();
  g.fillStyle = "#0c0e18"; g.textAlign = "left";
  g.font = `800 24px ${F.body}`; g.fillText(t.phone[0], 46, 366);
  g.font = `600 24px ${F.body}`;
  let line = "", y = 412;
  t.phone[1].split(" ").forEach(w => { if (g.measureText(line+w).width > W-100){ g.fillText(line, 46, y); line = ""; y += 32; } line += w+" "; });
  g.fillText(line, 46, y); g.globalAlpha = 1; g.textAlign = "start";
}

export function drawPoster(g, F){
  const W = 768, H = 1056; g.save(); g.scale(1.5, 1.5);
  g.fillStyle = "#2b3bff"; g.fillRect(0,0,W,H);
  g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 2;
  for (let i=0;i<9;i++){ g.beginPath(); g.arc(256,281,40+i*28,0,7); g.stroke(); }
  g.fillStyle = "#fff"; g.textAlign = "center";
  g.font = `800 200px ${F.display}`; g.fillText("TM", 256, 331);
  g.font = `700 30px ${F.body}`; g.fillText("Turgut Muradlı", 256, 549);
  g.globalAlpha = .7; g.font = `600 22px ${F.body}`; g.fillText("full-stack developer", 256, 591);
  g.restore();
}

export function drawPixel(g){
  const cell = 16, rows = ["...b..b.....","..b..b......","...b..b.....","............",".XXXXXXXX...",".XoooooXXXX.",".XoooooX..X.",".XoooooXXXX.",".XoooooX....","..XoooX.....","...XXX......","XXXXXXXXXX.."];
  g.fillStyle = "#f4f5f8"; g.fillRect(0,0,192,192);
  rows.forEach((row,y) => [...row].forEach((c,x) => { if (c === ".") return; g.fillStyle = c === "X" ? "#16171d" : c === "o" ? "#2b3bff" : "#8d95ad"; g.fillRect(x*cell, y*cell, cell, cell); }));
}

export function drawSky(g, day){
  const W = 512, H = 488, grd = g.createLinearGradient(0,0,0,H);
  if (day){ grd.addColorStop(0,"#6f8dff"); grd.addColorStop(1,"#cfe0ff"); } else { grd.addColorStop(0,"#070a24"); grd.addColorStop(1,"#2a2f6b"); }
  g.fillStyle = grd; g.fillRect(0,0,W,H);
  if (day){
    g.fillStyle = "#fff6d8"; g.beginPath(); g.arc(380,110,46,0,7); g.fill();
    g.fillStyle = "rgba(255,255,255,.9)";
    [[120,170],[300,260],[90,330]].forEach(([x,y]) => { g.beginPath(); g.arc(x,y,30,0,7); g.arc(x+34,y-12,36,0,7); g.arc(x+72,y,28,0,7); g.fill(); g.fillRect(x,y,72,28); });
  } else {
    const r = rng(7);
    for (let i=0;i<80;i++){ g.fillStyle = `rgba(255,255,255,${.3+r()*.7})`; g.fillRect(r()*W, r()*H*.85, 2+r()*2, 2+r()*2); }
    g.fillStyle = "#f4f1ff"; g.beginPath(); g.arc(370,120,40,0,7); g.fill();
    g.fillStyle = "#0d1130"; g.beginPath(); g.arc(388,108,36,0,7); g.fill();
  }
  g.fillStyle = day ? "#9aa8d6" : "#0c0f26";
  let x = 0; const r2 = rng(3), r3 = rng(11);
  while (x < W){ const w = 40+r2()*60, h = 60+r2()*120; g.fillRect(x, H-h, w-6, h); x += w; }
  if (!day){ g.fillStyle = "#ffd28a"; for (let i=0;i<46;i++) g.fillRect(r3()*W, H-20-r3()*110, 5, 7); }
}

export function drawLabel(g, F, text){
  g.clearRect(0,0,640,128); let fs = 52; g.font = `800 ${fs}px ${F.body}`;
  while (g.measureText(text).width > 540 && fs > 24){ fs -= 2; g.font = `800 ${fs}px ${F.body}`; }
  const w = g.measureText(text).width + 70; g.fillStyle = "#0c0e18"; rr(g, 320-w/2, 20, w, 88, 44); g.fill();
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 320, 66); g.textAlign = "start"; g.textBaseline = "alphabetic";
}
