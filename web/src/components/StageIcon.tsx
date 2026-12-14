const paths = {
  spark: "M10 3Q11 11 19 12Q11 13 10 21Q9 13 1 12Q9 11 10 3ZM19 2v6m-3-3h6M19 16v4m-2-2h4",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
  sound: "M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14",
  mute: "M3 9h4l5-4v14l-5-4H3z M16 10l5 5 M21 10l-5 5",
  music:
    "M9 17V6l11-3v12 M9 9l11-3 M9 17a3.5 2.6 0 1 1-7 0 3.5 2.6 0 1 1 7 0 M20 15a3.5 2.6 0 1 1-7 0 3.5 2.6 0 1 1 7 0",
  settings:
    "M3 6h8m4 0h6M3 12h3m4 0h11M3 18h11m4 0h3 M15 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  book: "M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4Q16 3 12 6v15 M5 8l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1",
  profile: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21q1-6 8-6t8 6",
  view: "M12 1v5m0 12v5M1 12h5m12 0h5M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  coin: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9h6v6H9Z",
  time: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2",
  arrow: "M2 12h19m-6-6 6 6-6 6",
  daily: "M3 17h18M6 21h12M5 17a7 7 0 1 1 14 0M12 2v4M3 6l3 3M21 6l-3 3",
  mark: "M17 9a5 5 0 1 1-10 0 5 5 0 0 1 10 0M1 15q5-3 11 0t11 0M4 19q4-2 8 0t8 0",
};
export function StageIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
