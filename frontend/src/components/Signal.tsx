"use client";

export function Mark() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden>
      {[18, 26, 12, 21].map((height, i) => (
        <rect
          key={i}
          x={2 + 8 * i}
          y={30 - height}
          width="5"
          height={height}
          rx="2"
          fill={i === 1 ? "#ffcf9d" : "#ff946c"}
        />
      ))}
    </svg>
  );
}
