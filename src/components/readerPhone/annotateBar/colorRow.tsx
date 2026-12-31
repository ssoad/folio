import React, { useEffect, useRef } from "react";

// A row of colours to pick from, with a wheel for any other colour
const ColorRow: React.FC<{
  colors: string[];
  current?: string;
  label: string;
  onPick: (color: string) => void;
  // How a colour looks on the page, where that's not the colour itself
  show?: (color: string) => string;
  // A colour from the wheel: shown as it's changed, kept when it's settled
  mixLabel?: string;
  onMix?: (color: string) => void;
  className?: string;
}> = ({ colors, current, label, onPick, show, mixLabel, onMix, className }) => {
  const wheel = useRef<HTMLInputElement>(null);
  const settle = useRef(onMix);
  settle.current = onMix;
  useEffect(() => {
    // React's onChange fires with every move in the colour picker; the
    // browser's own change event when it closes
    const input = wheel.current;
    if (!input) return;
    const handle = () => settle.current?.(input.value);
    input.addEventListener("change", handle);
    return () => input.removeEventListener("change", handle);
  }, []);
  return (
    <div
      className={"annotation-phone-colors " + (className || "")}
      role="radiogroup"
      aria-label={label}
    >
      {colors.map((color) => (
        <button
          type="button"
          key={color}
          role="radio"
          aria-checked={color === current}
          aria-label={label + " " + color}
          className={color === current ? "is-active" : ""}
          style={{ background: show ? show(color) : color }}
          onClick={() => onPick(color)}
        />
      ))}
      {onMix && (
        <label className="annotate-color-wheel" title={mixLabel}>
          <input
            ref={wheel}
            type="color"
            aria-label={mixLabel}
            value={/^#[\da-f]{6}$/i.test(current || "") ? current : "#1f2937"}
            onChange={(event) => onPick(event.target.value)}
          />
        </label>
      )}
    </div>
  );
};

export default ColorRow;
