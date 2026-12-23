import { useEffect, useState } from 'react';
import type { SavedRunRecord } from '../game/types';
import { renderEChallanCanvas } from './eChallanCanvas';

interface EChallanModalProps {
  run: SavedRunRecord;
  onRestart: () => void;
}

export function EChallanModal({ run, onRestart }: EChallanModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    const host = typeof window !== 'undefined' ? window.location.host || 'tirrirush.com' : 'tirrirush.com';
    const canvas = renderEChallanCanvas(run, host);
    setPreviewUrl(canvas.toDataURL('image/png'));
    setCopyStatus('idle');
  }, [run]);

  const handleDownloadPng = () => {
    const host = typeof window !== 'undefined' ? window.location.host || 'tirrirush.com' : 'tirrirush.com';
    const canvas = renderEChallanCanvas(run, host);
    const link = document.createElement('a');
    link.download = `tirri-rush-${run.lostRun ? 'lost' : 'echallan'}-${(run.timeMs / 1000).toFixed(2)}s.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleCopyImage = async () => {
    try {
      const host = typeof window !== 'undefined' ? window.location.host || 'tirrirush.com' : 'tirrirush.com';
      const canvas = renderEChallanCanvas(run, host);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
        setCopyStatus('failed');
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 2200);
    } catch {
      setCopyStatus('failed');
    }
  };

  const handlePostToX = () => {
    const timeStr = (run.timeMs / 1000).toFixed(2);
    const pageUrl = typeof window !== 'undefined' ? window.location.href : 'https://tirrirush.com';
    const text = run.lostRun
      ? `I LOST on TIRRI RUSH! Crossed the finish line with ${run.leftoverPassengers.length} passenger(s) still stuck in my rickshaw! 🛺😭`
      : `Just tore through Delhi in ${timeStr}s on TIRRI RUSH! 🛺💥
Rank #${run.racePosition}/${run.totalRacers} • ${run.passengersDelivered} sawaari dropped (₹${run.fareEarnedInr}) • ${run.scootersDestroyed} scooters exploded.
Beat my E-Challan time:`;
    const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(pageUrl)}`;
    window.open(intent, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="finish-overlay">
      <div className={`challan-modal ${run.lostRun ? 'is-lost' : ''}`}>
        <div className="challan-preview-col">
          {previewUrl && (
            <img
              src={previewUrl}
              alt={run.lostRun ? 'Run Failed — Passengers Left Onboard' : 'Delhi Street E-Challan Receipt'}
              className="challan-img"
            />
          )}
        </div>

        <div className="challan-actions-col">
          <div className={`challan-action-head ${run.lostRun ? 'lost-head' : ''}`}>
            <span className={`action-badge ${run.lostRun ? 'badge-lost' : ''}`}>
              {run.lostRun
                ? 'YOU LOST — SAWAARI LEFT ONBOARD!'
                : run.isNewPb
                  ? 'NEW PERSONAL BEST'
                  : 'CHAI STOP REACHED'}
            </span>
            <h2 className="action-time">{(run.timeMs / 1000).toFixed(2)}s</h2>

            {run.lostRun ? (
              <div className="lost-details">
                <p className="lost-hindi">“अरे भैया! मेरा स्टेशन निकल गया!”</p>
                <p className="action-sub">
                  You crossed the finish line with <strong>{run.leftoverPassengers.length}</strong> passenger(s) still onboard (run disqualified):
                </p>
                <ul className="leftover-list">
                  {run.leftoverPassengers.map((p, idx) => (
                    <li key={idx}>
                      <strong>{p.name}</strong> — missed {p.destName}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="action-sub">
                All passengers dropped cleanly! Run saved to your Local PB Board.
              </p>
            )}
          </div>

          <button type="button" className="x-share-btn" onClick={handlePostToX}>
            POST TO X
          </button>

          <div className="challan-btn-row">
            <button type="button" className="paper-btn" onClick={handleDownloadPng}>
              DOWNLOAD PNG
            </button>
            <button type="button" className="paper-btn" onClick={handleCopyImage}>
              {copyStatus === 'copied'
                ? 'COPIED!'
                : copyStatus === 'failed'
                  ? 'USE DOWNLOAD'
                  : 'COPY IMAGE'}
            </button>
          </div>

          <button type="button" className="race-btn full-width" onClick={onRestart}>
            {run.lostRun ? 'TRY AGAIN' : 'RACE AGAIN'} <span className="key-cap">R</span>
          </button>
        </div>
      </div>
    </div>
  );
}
