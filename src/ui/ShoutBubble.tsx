import type { StreetShout } from '../game/types';

interface ShoutBubbleProps {
  shout: StreetShout | null;
}

export function ShoutBubble({ shout }: ShoutBubbleProps) {
  if (!shout) return null;

  return (
    <div
      key={shout.id}
      className="shout-bubble"
      style={{
        left: `${shout.screenX.toFixed(1)}%`,
        top: `${shout.screenY.toFixed(1)}%`,
      }}
      role="status"
      aria-live="polite"
    >
      <span className="shout-speaker">{shout.speaker}</span>
      <span className="shout-hindi">{shout.hindi}</span>
      <span className="shout-hinglish">{shout.hinglish}</span>
      <span className="shout-tail" aria-hidden="true" />
    </div>
  );
}
