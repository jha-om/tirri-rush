import { useRef } from 'react';
import type { DvdHudState } from '../game/types';

interface DvdDeckProps {
  dvd: DvdHudState;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onCycleVolume: () => void;
  onAddLocalFiles: (files: FileList) => void;
}

export function DvdDeck({
  dvd,
  onPrev,
  onTogglePlay,
  onNext,
  onCycleVolume,
  onAddLocalFiles,
}: DvdDeckProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!dvd.attached) return null;

  const volLabel = dvd.volume >= 0.9 ? 'HI' : dvd.volume >= 0.6 ? 'MD' : 'LO';
  const eqHeight = (mult: number) =>
    dvd.playing ? `${Math.round(28 + dvd.beatPulse * 72 * mult)}%` : '18%';

  return (
    <div className="dvd-deck" aria-label="Tirri 6283-IC DVD Player">
      <div className="dvd-top-bar">
        <span className="dvd-brand">6283-IC DVD/USB</span>
        <span className="dvd-slot-badge">
          {dvd.sourceKind === 'custom-file' ? 'MP3' : 'DEMO'} {dvd.trackIndex + 1}/{dvd.trackCount}
        </span>
      </div>

      <div className="dvd-lcd">
        <div className="dvd-eq" aria-hidden="true">
          <span style={{ height: eqHeight(0.75) }} />
          <span style={{ height: eqHeight(1.0) }} />
          <span style={{ height: eqHeight(0.6) }} />
        </div>
        <div className="dvd-ticker-wrap">
          <span className="dvd-ticker-text" title={dvd.trackTitle}>
            {dvd.trackTitle}
          </span>
        </div>
      </div>

      <div className="dvd-controls-row">
        <button
          type="button"
          className="dvd-btn"
          onClick={onPrev}
          title="Previous Track ([ or Q)"
        >
          ⏮
        </button>
        <button
          type="button"
          className={`dvd-btn ${dvd.playing ? 'is-playing' : ''}`}
          onClick={onTogglePlay}
          title="Play / Pause (P)"
        >
          {dvd.playing ? '⏸' : '▶'}
        </button>
        <button
          type="button"
          className="dvd-btn"
          onClick={onNext}
          title="Next Track (] or N)"
        >
          ⏭
        </button>
        <button
          type="button"
          className="dvd-btn dvd-vol"
          onClick={onCycleVolume}
          title="DVD Volume"
        >
          {volLabel}
        </button>
        <button
          type="button"
          className="dvd-btn dvd-upload"
          onClick={() => fileInputRef.current?.click()}
          title="Load local .mp3/.wav songs into DVD deck"
        >
          +MP3
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onAddLocalFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
      </div>
    </div>
  );
}
