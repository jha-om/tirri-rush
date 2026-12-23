import { SECTORS, TIRRI_SKINS } from '../game/constants';
import type { SavedRunRecord } from '../game/types';

function formatReceiptTime(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/**
 * Generates an authentic yellowed-paper Delhi Traffic Police E-Challan PNG (1080x1350)
 * ready for direct download, clipboard copy, or viral X/Twitter sharing.
 */
export function renderEChallanCanvas(run: SavedRunRecord, siteHost = 'tirrirush.com'): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context for E-Challan');

  // 1. Aged yellowed carbon-copy challan paper base
  ctx.fillStyle = '#efe5cb';
  ctx.fillRect(0, 0, W, H);

  // Subtle paper fiber grain & coffee-ring wear
  for (let i = 0; i < 4200; i++) {
    const x = ((i * 733) % W);
    const y = ((i * 499 + (i % 13) * 19) % H);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 108, 72, 0.09)' : 'rgba(255, 252, 240, 0.14)';
    ctx.fillRect(x, y, 3, 3);
  }

  // Subtle chai-cup stain ring in bottom-right corner
  ctx.save();
  ctx.strokeStyle = 'rgba(145, 92, 46, 0.14)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(920, 1110, 112, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Perforated tear-off serrated top & bottom edges
  ctx.fillStyle = '#1d1916';
  for (let x = 0; x < W; x += 28) {
    ctx.beginPath();
    ctx.arc(x + 14, 0, 8, 0, Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 14, H, 8, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Outer heavy ink double border
  ctx.strokeStyle = '#1d1916';
  ctx.lineWidth = 10;
  ctx.strokeRect(36, 40, W - 72, H - 80);
  ctx.lineWidth = 3;
  ctx.strokeRect(52, 56, W - 104, H - 112);

  // Header band
  ctx.fillStyle = '#1d1916';
  ctx.fillRect(52, 56, W - 104, 152);

  ctx.fillStyle = '#f4c430';
  ctx.font = '700 84px Teko, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DELHI STREET E-CHALLAN', W / 2, 116);

  ctx.fillStyle = '#f7f3ea';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('OFFICIAL TIRRI RUSH TIME-TRIAL VIOLATION RECEIPT  •  DL-1ER', W / 2, 174);

  // Challan Serial & Timestamp row
  const serialNo = `DL/TR/${run.id.slice(-6).toUpperCase()}`;
  const skinName = (TIRRI_SKINS.find((s) => s.id === run.skinId)?.name ?? 'Classic Badmash Blue').toUpperCase();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1d1916';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(`CHALLAN NO: ${serialNo}`, 82, 248);
  ctx.textAlign = 'right';
  ctx.fillText(`DATE: ${new Date(run.createdAt).toLocaleDateString('en-IN')}`, W - 82, 248);

  // Dashed tear divider
  const drawDashedLine = (y: number) => {
    ctx.save();
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(76, y);
    ctx.lineTo(W - 76, y);
    ctx.stroke();
    ctx.restore();
  };

  drawDashedLine(276);

  // Driver & Vehicle block
  ctx.textAlign = 'left';
  ctx.fillStyle = '#5c5244';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('OFFENDING DRIVER', 82, 316);
  ctx.fillStyle = '#1d1916';
  ctx.font = '800 36px "JetBrains Mono", monospace';
  ctx.fillText(run.driverLabel, 82, 362);

  ctx.fillStyle = '#5c5244';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(`VEHICLE: E-RICKSHAW (${skinName})`, 82, 404);

  // Big Hero Final Time Box
  ctx.fillStyle = '#f7f3ea';
  ctx.fillRect(76, 434, W - 152, 176);
  ctx.strokeStyle = '#1d1916';
  ctx.lineWidth = 5;
  ctx.strokeRect(76, 434, W - 152, 176);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#5c5244';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('VERIFIED SPRINT TIME (CHANDNI CHOWK -> CP)', 106, 472);

  ctx.fillStyle = '#1d1916';
  ctx.font = '800 96px "JetBrains Mono", monospace';
  ctx.fillText(formatReceiptTime(run.timeMs), 104, 558);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#197a4b';
  ctx.font = '700 54px Teko, sans-serif';
  ctx.fillText(`RANK #${run.racePosition}/${run.totalRacers}`, W - 104, 548);

  // Rotated Red Ink Rubber Stamp (NEW PB! / WANTED / SPEED DEMON / CHALLAN ISSUED)
  const stampText = run.lostRun
    ? 'YOU LOST!'
    : run.isNewPb
      ? 'NEW PB!'
      : run.timeMs < 62000
        ? 'TOP 10%'
        : run.scootersDestroyed >= 2
          ? 'WANTED'
          : 'CHALLAN PAID';

  ctx.save();
  ctx.translate(825, 342);
  ctx.rotate(-0.22);
  ctx.strokeStyle = '#c92a2a';
  ctx.lineWidth = 8;
  ctx.strokeRect(-150, -48, 300, 96);
  ctx.lineWidth = 3;
  ctx.strokeRect(-140, -38, 280, 76);
  ctx.fillStyle = '#c92a2a';
  ctx.font = '700 66px Teko, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stampText, 0, 5);
  ctx.restore();

  // Sector Splits Table
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1d1916';
  ctx.font = '700 38px Teko, sans-serif';
  ctx.fillText('SECTOR SPLITS (4 DELHI SECTORS)', 82, 654);

  const splitBoxW = (W - 152 - 36) / 4;
  for (let i = 0; i < 4; i++) {
    const bx = 76 + i * (splitBoxW + 12);
    const by = 678;
    ctx.fillStyle = '#f7f3ea';
    ctx.fillRect(bx, by, splitBoxW, 96);
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, by, splitBoxW, 96);

    ctx.fillStyle = '#1a5c38';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(`S${i + 1} ${SECTORS[i].name.split(' ')[0]}`, bx + 12, by + 28);

    const prev = i === 0 ? 0 : (run.sectorSplitsMs[i - 1] ?? 0);
    const cur = run.sectorSplitsMs[i] ?? run.timeMs;
    const segMs = Math.max(0, cur - prev);
    ctx.fillStyle = '#1d1916';
    ctx.font = '800 30px "JetBrains Mono", monospace';
    ctx.fillText(`${(segMs / 1000).toFixed(2)}s`, bx + 12, by + 70);
  }

  // Chaos & Violation Stats Grid (2x3)
  const potholesDodged = Math.max(0, run.potholesTotal - run.potholesHit);
  const cowsSpared = Math.max(0, run.cowsTotal - run.cowPenalties);
  const statCards: Array<{ label: string; value: string; accent?: string }> = [
    { label: 'SCOOTERS EXPLODED', value: String(run.scootersDestroyed), accent: '#d63031' },
    { label: 'TOP SPEED', value: `${run.topSpeedKmh} KM/H`, accent: '#1f5fa8' },
    { label: 'POTHOLES DODGED', value: `${potholesDodged}/${run.potholesTotal}` },
    {
      label: 'COWS SPARED / BONKED',
      value: `${cowsSpared} / ${run.cowPenalties}`,
      accent: run.cowPenalties > 0 ? '#d63031' : '#197a4b',
    },
    { label: 'SAWAARI & FARE', value: `${run.passengersDelivered ?? 0} • ₹${run.fareEarnedInr ?? 0}`, accent: '#197a4b' },
    { label: 'TOTAL AIRTIME', value: `${run.airtimeSec.toFixed(2)}s` },
  ];

  const colW = (W - 152 - 20) / 2;
  const rowH = 98;
  statCards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = 76 + col * (colW + 20);
    const cy = 800 + row * (rowH + 14);

    ctx.fillStyle = '#f7f3ea';
    ctx.fillRect(cx, cy, colW, rowH);
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx, cy, colW, rowH);

    ctx.fillStyle = '#5c5244';
    ctx.font = '700 19px "JetBrains Mono", monospace';
    ctx.fillText(card.label, cx + 18, cy + 30);

    ctx.fillStyle = card.accent ?? '#1d1916';
    ctx.font = '800 38px "JetBrains Mono", monospace';
    ctx.fillText(card.value, cx + 18, cy + 72);
  });

  // Officer Hindi Remarks Box
  drawDashedLine(1148);
  const remark =
    run.lostRun
      ? `DISQUALIFIED: ${run.leftoverPassengers.length} SAWAARI LEFT IN RICKSHAW — MISSED METRO STOP!`
      : run.cowPenalties > 0
        ? 'REMARK: "ओए! गाय है! देख के नहीं चला सकता?!" (+2.0s FINE)'
      : run.trafficHits > 0
        ? 'REMARK: "ओए! देख के नहीं चला सकता?!" — FULL DELHI DRIVING'
        : 'REMARK: CLEAN CUTTING! NO CHALLAN! FULL WASOOL!';

  ctx.fillStyle = '#1d1916';
  ctx.font = '800 24px "Noto Sans Devanagari", "JetBrains Mono", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(remark, W / 2, 1188);

  // Footer Watermark + Organic Traffic URL
  ctx.fillStyle = '#1d1916';
  ctx.fillRect(52, 1222, W - 104, 72);
  ctx.fillStyle = '#f4c430';
  ctx.font = '700 44px Teko, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TIRRI RUSH  •  HORN OK PLEASE', 82, 1262);

  ctx.fillStyle = '#f7f3ea';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(siteHost.toUpperCase(), W - 82, 1260);

  return canvas;
}
