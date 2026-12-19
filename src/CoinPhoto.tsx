import { useState } from "react";

// A profile picture that turns like a coin. The front is whatever photo they
// chose for themselves; the back is their own real photo, and it comes up when
// the coin is turned. Anyone can turn it, as often as they like.
export function CoinPhoto({
  free,
  human,
  size = 72,
}: {
  free?: string | null;
  human?: string | null;
  size?: number;
}) {
  const [flipped, setFlipped] = useState(false);
  const front = free ?? human ?? null;
  const back = human ?? null;
  const canFlip = !!front && !!back && front !== back;
  return (
    <div
      className={"coin" + (flipped ? " coinflipped" : "") + (canFlip ? " canflip" : "")}
      style={{ width: size, height: size }}
      onClick={() => canFlip && setFlipped((v) => !v)}
      role={canFlip ? "button" : undefined}
      aria-label={canFlip ? "Turn the photo" : undefined}
    >
      <div className="coininner">
        <div className="coinface">
          {front ? <img src={front} alt="" /> : <img src="./default-avatar.svg" alt="" />}
        </div>
        <div className="coinface coinback">
          {back ? <img src={back} alt="" /> : null}
        </div>
      </div>
    </div>
  );
}
