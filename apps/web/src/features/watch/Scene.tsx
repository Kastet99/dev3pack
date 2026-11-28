import styles from "./watch.module.css";

/** One palm: a leaning trunk and a fan of fronds. Original artwork. */
function Palm({ x, height, lean }: { x: number; height: number; lean: number }) {
  const top = 600 - height;
  const tip = x + lean;
  return (
    <g>
      <path d={`M${x - 7} 600 Q${x + lean * 0.2} ${top + height * 0.5} ${tip - 3} ${top} L${tip + 4} ${top} Q${x + lean * 0.4 + 6} ${top + height * 0.55} ${x + 9} 600 Z`} />
      {[
        "q-50 -34 -96 8 q48 -14 96 -8",
        "q-38 -62 -92 -52 q52 14 92 52",
        "q6 -62 -34 -86 q18 40 34 86",
        "q28 -58 78 -62 q-46 20 -78 62",
        "q56 -30 98 14 q-50 -20 -98 -14",
        "q30 6 52 52 q-34 -30 -52 -52",
        "q-34 4 -58 48 q30 -32 58 -48",
      ].map((frond) => (
        <path key={frond} d={`M${tip} ${top} ${frond} Z`} />
      ))}
    </g>
  );
}

/** Late-afternoon sky, sun, hills, far skyline and palms behind everything. */
export function Scene() {
  return (
    <div className={styles.sky} aria-hidden="true">
      <svg viewBox="0 0 1600 600" preserveAspectRatio="xMidYMax slice">
        <circle cx="1180" cy="190" r="150" fill="#f6dca2" opacity="0.55" />
        <circle cx="1180" cy="190" r="104" fill="#fbe8b8" opacity="0.6" />
        <path d="M0 420 Q180 300 390 390 T800 360 T1220 400 T1600 330 V600 H0 Z" fill="#8d6a4d" opacity="0.55" />
        <path
          d="M0 600 V450 h70 v-52 h60 v30 h48 v-96 h52 v96 h40 v-40 h92 v62 h66 v-128 h34 v-26 h22 v26 h30 v128 h74 v-70 h86 v40 h52 v-90 h70 v90 h58 v-44 h96 v74 h70 v-118 h58 v118 h44 v-60 h92 v50 h62 v-100 h46 v100 h76 v-46 h58 V600 Z"
          fill="#5c4d3b"
          opacity="0.5"
        />
        <g fill="#2f2c22" opacity="0.7">
          <Palm x={60} height={330} lean={38} />
          <Palm x={150} height={240} lean={-20} />
          <Palm x={1500} height={360} lean={-46} />
          <Palm x={1405} height={225} lean={16} />
        </g>
        <g stroke="#2f2c22" strokeWidth="2.5" fill="none" opacity="0.55">
          <path d="M0 120 Q400 185 820 130 T1600 150" />
          <path d="M0 150 Q420 215 820 160 T1600 182" />
          <path d="M520 92 q10 -12 20 0 q10 -12 20 0 M590 118 q8 -9 16 0 q8 -9 16 0" />
        </g>
      </svg>
    </div>
  );
}
