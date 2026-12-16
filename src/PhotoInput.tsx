// One way to add a photo, with both choices: take one now, or pick one already
// on the phone. Every photo then goes through the crop step.
export function PhotoInput({
  onPick,
  disabled,
  label = "Add photo",
}: {
  onPick: (file: File) => void;
  disabled?: boolean;
  label?: string;
}) {
  const take = (el: HTMLInputElement | null) => {
    if (el) el.value = "";
  };
  return (
    <div className="photoinput">
      <div className="photoinput-label">{label}</div>
      <div className="photoinput-row">
        <label className="upload">
          <span>Camera</span>
          <input
            type="file"
            accept="image/*"
            capture="user"
            disabled={disabled}
            onClick={(e) => take(e.currentTarget)}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPick(f);
            }}
          />
        </label>
        <label className="upload">
          <span>Gallery</span>
          <input
            type="file"
            accept="image/*"
            disabled={disabled}
            onClick={(e) => take(e.currentTarget)}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPick(f);
            }}
          />
        </label>
      </div>
    </div>
  );
}
