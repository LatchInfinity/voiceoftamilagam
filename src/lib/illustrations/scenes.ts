/**
 * Editorial news illustrations, drawn as SVG strings.
 *
 * House style: warm cream background, a periwinkle sleeve with an orange ribbed
 * cuff reaching in from the frame edge, a flat grey hand holding the story's key
 * object, light grey background shapes and small orange/indigo motion dashes.
 *
 * Every scene renders on a 400x225 (16:9) canvas. Keys are stable: they are
 * stored on articles as `/illustrations/<key>.svg`.
 */

const P = {
  bg: "#F7ECDD",
  bgDeep: "#EFDFC9",
  mist: "#E1DCD4",
  mist2: "#CFCAC2",
  hand: "#B8BCC5",
  handDark: "#989DA8",
  handLight: "#CCCFD6",
  indigo: "#5B5FAA",
  indigoDark: "#45498F",
  indigoLight: "#9496CE",
  navy: "#2F3266",
  orange: "#E5733A",
  orangeDark: "#C4582A",
  orangeLight: "#F3A774",
  paper: "#FBF8F3",
  gold: "#E9A93B",
  goldDark: "#C9871F",
  red: "#D9553A",
  green: "#7FA36B",
  greenDark: "#5E8450",
  greenLight: "#D3DFC0",
  sky: "#C9D3E6",
  earth: "#B98A5E",
} as const;

type HandPose = "grip" | "pinch" | "open";

/** Where the held object sits, in the hand's local coordinates (wrist at 0,0, arm pointing +x). */
const HAND_ANCHOR: Record<HandPose, [number, number]> = {
  grip: [37, 2],
  pinch: [62, -3],
  open: [30, -16],
};

const SLEEVE = `
<path d="M-380 -25H-30V25H-380Z" fill="${P.indigo}"/>
<path d="M-380 9H-30V25H-380Z" fill="${P.indigoDark}"/>
<path d="M-150 -25Q-140 0-152 25M-96 -25Q-88 -4-100 25" stroke="${P.indigoDark}" stroke-width="2" fill="none" opacity=".55"/>
<rect x="-38" y="-28" width="32" height="56" rx="6" fill="${P.orange}"/>
<path d="M-31 -26V26M-23 -26V26M-15 -26V26" stroke="${P.orangeDark}" stroke-width="2.6"/>
<rect x="-9" y="-15" width="16" height="30" fill="${P.hand}"/>`;

const HANDS: Record<HandPose, string> = {
  grip: `
<path d="M-6 -18C10 -24 26 -24 34 -18L36 18C24 24 8 24 -6 18Z" fill="${P.hand}"/>
<path d="M-6 6C10 12 24 14 36 12L36 18C24 24 8 24 -6 18Z" fill="${P.handDark}"/>
<g fill="${P.handLight}" stroke="${P.handDark}" stroke-width="1.3">
<rect x="26" y="-19" width="22" height="10" rx="5"/>
<rect x="27" y="-8" width="23" height="10" rx="5"/>
<rect x="27" y="3" width="22" height="10" rx="5"/>
<rect x="25" y="14" width="19" height="9" rx="4.5"/>
</g>
<path d="M4 -16C14 -30 34 -33 44 -25C48 -22 46 -16 40 -17C30 -21 20 -17 12 -8Z" fill="${P.hand}" stroke="${P.handDark}" stroke-width="1.3"/>`,
  pinch: `
<path d="M-6 -17C10 -22 28 -20 36 -12L38 12C26 20 8 20 -6 17Z" fill="${P.hand}"/>
<path d="M-6 6C8 12 26 14 38 10L38 12C26 20 8 20 -6 17Z" fill="${P.handDark}"/>
<g fill="${P.handLight}" stroke="${P.handDark}" stroke-width="1.3">
<path d="M30 0H40A6 6 0 0 1 40 12H30Z"/>
<path d="M28 9H37A5.5 5.5 0 0 1 37 20H28Z"/>
<rect x="28" y="-17" width="38" height="10" rx="5"/>
</g>
<rect x="20" y="-6" width="40" height="10" rx="5" transform="rotate(-10 20 -1)" fill="${P.hand}" stroke="${P.handDark}" stroke-width="1.3"/>`,
  open: `
<path d="M-6 -14H46C54 -14 58 -10 58 -6C58 -2 54 0 48 0H38V14C24 20 8 20 -6 16Z" fill="${P.hand}"/>
<path d="M-6 6C8 12 26 14 38 10V14C24 20 8 20 -6 16Z" fill="${P.handDark}"/>
<path d="M26 -14V-5M36 -14V-5M46 -13V-4" stroke="${P.handDark}" stroke-width="1.4"/>
<path d="M10 -14C14 -26 26 -28 28 -21C28 -17 23 -15 20 -14Z" fill="${P.hand}" stroke="${P.handDark}" stroke-width="1.3"/>`,
};

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Draw an arm whose hand holds a point.
 * @param px,py   world point the hand holds
 * @param angle   direction the forearm points (degrees; 0 = arm enters from the left)
 * @param flip    mirror the hand so the thumb stays on top for arms entering from the right
 */
function arm(px: number, py: number, angle: number, pose: HandPose, scale = 1, flip = false): string {
  const [ax, ay0] = HAND_ANCHOR[pose];
  const ay = flip ? -ay0 : ay0;
  const rad = (angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const x = px - scale * (ax * c - ay * s);
  const y = py - scale * (ax * s + ay * c);
  return `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${angle}) scale(${scale} ${flip ? -scale : scale})">${SLEEVE}${HANDS[pose]}</g>`;
}

function dashes(x: number, y: number, color: string = P.orange, rotate = 0): string {
  return `<path transform="rotate(${rotate} ${x} ${y})" d="M${x} ${y}l12 -7M${x + 4} ${y + 9}l14 -8M${x + 11} ${y + 18}l9 -5" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
}

function cloud(cx: number, cy: number, scale: number, fill: string = P.mist2): string {
  return `<g transform="translate(${cx} ${cy}) scale(${scale})" fill="${fill}"><circle cx="-22" cy="4" r="16"/><circle cx="0" cy="-8" r="22"/><circle cx="24" cy="2" r="17"/><rect x="-40" y="2" width="80" height="18" rx="9"/></g>`;
}

function sun(cx: number, cy: number, r: number): string {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const x1 = cx + Math.cos(a) * (r + 6);
    const y1 = cy + Math.sin(a) * (r + 6);
    const x2 = cx + Math.cos(a) * (r + 14);
    const y2 = cy + Math.sin(a) * (r + 14);
    return `M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}`;
  }).join("");
  return `<path d="${rays}" stroke="${P.orange}" stroke-width="3.5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${P.orange}"/>`;
}

function skyline(x: number, baseY: number, fill: string = P.mist): string {
  const blocks = [
    [0, 46, 22], [24, 70, 26], [52, 38, 18], [72, 88, 24], [98, 56, 30], [130, 74, 20], [152, 44, 26],
  ];
  return `<g fill="${fill}">${blocks.map(([dx, h, w]) => `<rect x="${x + dx}" y="${baseY - h}" width="${w}" height="${h}"/>`).join("")}</g>`;
}

function crowd(x: number, baseY: number, count: number, fill: string = P.mist2): string {
  return `<g fill="${fill}">${Array.from({ length: count }, (_, i) => {
    const cx = x + i * 26;
    const lift = (i % 3) * 6;
    return `<circle cx="${cx}" cy="${baseY - 46 - lift}" r="10"/><rect x="${cx - 14}" y="${baseY - 34 - lift}" width="28" height="${34 + lift}" rx="12"/>`;
  }).join("")}</g>`;
}

function rain(x: number, y: number, cols: number, color: string = P.indigoLight): string {
  return `<g stroke="${color}" stroke-width="3" stroke-linecap="round">${Array.from({ length: cols }, (_, i) => {
    const dx = x + i * 16;
    const dy = y + (i % 2) * 14;
    return `<path d="M${dx} ${dy}l-5 12M${dx - 8} ${dy + 26}l-5 12"/>`;
  }).join("")}</g>`;
}

function waves(y: number, fill: string): string {
  return `<path d="M0 ${y}Q25 ${y - 10} 50 ${y}T100 ${y}T150 ${y}T200 ${y}T250 ${y}T300 ${y}T350 ${y}T400 ${y}V225H0Z" fill="${fill}"/>`;
}

function rupeeCoin(cx: number, cy: number, r: number, fill: string = P.orange, edge: string = P.orangeDark): string {
  return `<ellipse cx="${cx}" cy="${cy + 4}" rx="${r}" ry="${r * 0.38}" fill="${edge}"/><ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 0.38}" fill="${fill}"/><text x="${cx}" y="${cy + 3.5}" font-family="Arial,sans-serif" font-size="${r * 0.7}" font-weight="700" text-anchor="middle" fill="${P.paper}">₹</text>`;
}

const SCENES = {
  rain: () => `
${sun(300, 70, 20)}${cloud(322, 90, 0.8, P.mist)}
${cloud(105, 62, 1.15)}
${rain(68, 98, 7)}
<path d="M28 150H96A10 10 0 1 0 86 140M20 174H112A12 12 0 1 1 100 186" stroke="${P.mist2}" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M137 118Q215 20 293 118Q273 106 254 118Q234 106 215 118Q196 106 176 118Q157 106 137 118Z" fill="${P.indigo}"/>
<path d="M215 52Q235 80 254 118Q273 106 293 118Q270 66 215 52Z" fill="${P.indigoLight}" opacity=".55"/>
<path d="M215 52Q196 80 176 118M215 52Q234 80 254 118" stroke="${P.indigoDark}" stroke-width="2.5" fill="none"/>
<rect x="213" y="40" width="4" height="13" rx="2" fill="${P.navy}"/>
<path d="M215 118V180Q215 194 228 194Q241 194 241 182" stroke="${P.navy}" stroke-width="5" fill="none" stroke-linecap="round"/>
${arm(215, 160, 200, "grip", 1, true)}
${dashes(318, 150)}${dashes(46, 40, P.indigoLight, 10)}`,

  flood: () => `
${rain(40, 20, 22)}
<path d="M36 124L96 82L156 124Z" fill="${P.mist2}"/><rect x="50" y="122" width="92" height="40" fill="${P.mist}"/><rect x="84" y="130" width="22" height="18" fill="${P.paper}"/>
${waves(146, P.indigoLight)}${waves(172, P.indigo)}${waves(198, P.indigoDark)}
<circle cx="258" cy="132" r="30" fill="none" stroke="${P.orange}" stroke-width="14"/>
<circle cx="258" cy="132" r="30" fill="none" stroke="${P.paper}" stroke-width="14" stroke-dasharray="12 35.1" stroke-dashoffset="6"/>
${arm(258, 100, 78, "grip")}
${dashes(330, 150, P.paper)}`,

  storm: () => `
${cloud(150, 62, 1.6, "#7D80AE")}${cloud(300, 46, 0.9)}
<path d="M164 96L142 134H160L148 172L186 120H166L180 96Z" fill="${P.orange}"/>
${rain(60, 112, 5, P.indigoLight)}
<path d="M220 128H310Q326 128 326 114M210 152H330Q348 152 348 168M230 176H300" stroke="${P.mist2}" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M300 226V92" stroke="${P.navy}" stroke-width="6" stroke-linecap="round"/>
<path d="M300 96L246 106L300 120Z" fill="${P.orange}"/><path d="M300 122L250 132L300 146Z" fill="${P.red}"/>
${arm(300, 186, 186, "grip", 1, true)}
${dashes(40, 30, P.indigo)}`,

  heat: () => `
<path d="M${300 - 60} 70H${300 + 60}M300 10V130" stroke="${P.orangeLight}" stroke-width="2" opacity=".5"/>
${sun(300, 70, 34)}
<g stroke="${P.orangeLight}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M40 112q10 -8 20 0t20 0t20 0"/><path d="M60 132q10 -8 20 0t20 0t20 0"/><path d="M290 150q10 -8 20 0t20 0t20 0"/></g>
${skyline(20, 205)}
<rect y="200" width="400" height="25" fill="${P.bgDeep}"/>
<rect x="170" y="44" width="24" height="116" rx="12" fill="${P.paper}" stroke="${P.mist2}" stroke-width="3"/>
<rect x="177" y="62" width="10" height="100" rx="5" fill="${P.red}"/>
<circle cx="182" cy="168" r="19" fill="${P.red}"/>
<path d="M196 70h8M196 86h6M196 102h8M196 118h6" stroke="${P.mist2}" stroke-width="2.5" stroke-linecap="round"/>
${arm(182, 128, -14, "grip")}
${dashes(236, 46)}`,

  train: () => `
${skyline(232, 150)}
<rect y="186" width="400" height="6" fill="${P.mist2}"/>
<g fill="${P.mist2}">${Array.from({ length: 14 }, (_, i) => `<rect x="${8 + i * 30}" y="192" width="14" height="6"/>`).join("")}</g>
<path d="M20 126H206Q234 126 244 150L250 174Q252 184 242 184H20Z" fill="${P.paper}"/>
<rect x="20" y="158" width="228" height="9" fill="${P.indigo}"/>
<g fill="${P.indigoDark}">${[30, 64, 98, 132, 166].map((x) => `<rect x="${x}" y="136" width="26" height="16" rx="3"/>`).join("")}</g>
<path d="M204 134Q226 134 234 152H204Z" fill="${P.indigoDark}"/>
<circle cx="243" cy="172" r="3.5" fill="${P.orange}"/>
<rect x="20" y="176" width="230" height="8" fill="${P.mist2}"/>
<path d="M0 140H14M0 156H10M0 172H16" stroke="${P.indigoLight}" stroke-width="3" stroke-linecap="round"/>
<path d="M300 -4V72" stroke="${P.navy}" stroke-width="6"/>
<rect x="283" y="70" width="34" height="42" rx="15" fill="none" stroke="${P.indigo}" stroke-width="7"/>
${arm(300, 106, -110, "grip")}
${dashes(344, 52)}${dashes(240, 30, P.indigoLight)}`,

  bus: () => `
${skyline(6, 160)}
<rect y="186" width="400" height="39" fill="${P.bgDeep}"/>
<path d="M10 206H50M90 206H130M170 206H210M250 206H290M330 206H370" stroke="${P.paper}" stroke-width="4"/>
<rect x="30" y="98" width="232" height="80" rx="12" fill="${P.orange}"/>
<rect x="30" y="98" width="232" height="14" rx="7" fill="${P.orangeDark}"/>
<g fill="${P.paper}">${[44, 82, 120, 158].map((x) => `<rect x="${x}" y="118" width="30" height="26" rx="4"/>`).join("")}</g>
<rect x="222" y="118" width="26" height="52" rx="3" fill="${P.indigoDark}"/>
<rect x="30" y="152" width="188" height="8" fill="${P.indigo}"/>
<g fill="${P.navy}"><circle cx="76" cy="180" r="14"/><circle cx="214" cy="180" r="14"/></g>
<g fill="${P.mist2}"><circle cx="76" cy="180" r="6"/><circle cx="214" cy="180" r="6"/></g>
<path d="M322 226V96" stroke="${P.navy}" stroke-width="6"/>
<circle cx="322" cy="78" r="22" fill="${P.indigo}"/><rect x="310" y="68" width="24" height="16" rx="4" fill="${P.paper}"/><rect x="314" y="72" width="16" height="6" fill="${P.indigoLight}"/>
${arm(322, 150, 186, "grip", 1, true)}
${dashes(280, 40, P.indigoLight)}`,

  flight: () => `
${cloud(80, 160, 0.9, P.mist)}${cloud(330, 60, 0.8, P.mist)}
<path d="M30 200Q160 40 362 64" stroke="${P.indigoLight}" stroke-width="3" stroke-dasharray="6 8" fill="none"/>
<g transform="translate(250 84) rotate(-12)">
<path d="M-6 -6L-24 -36H-12L18 -6Z" fill="${P.indigoLight}"/>
<path d="M-70 0Q-70 -12 -50 -12H50Q72 -12 78 0Q72 10 50 10H-50Q-70 10 -70 0Z" fill="${P.paper}"/>
<path d="M-58 -10L-74 -38H-60L-36 -10Z" fill="${P.indigo}"/>
<path d="M-12 2L-36 44H-20L22 2Z" fill="${P.indigo}"/>
<rect x="-26" y="14" width="22" height="9" rx="4.5" fill="${P.orange}"/>
<g fill="${P.indigoDark}">${[-40, -28, -16, -4, 8, 20, 32].map((x) => `<circle cx="${x}" cy="-3" r="2.6"/>`).join("")}</g>
<path d="M60 -8Q72 -8 74 -2H60Z" fill="${P.indigoDark}"/>
</g>
<g transform="translate(130 150) rotate(-8)">
<rect x="-44" y="-26" width="88" height="52" rx="6" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M-44 -14V-20A6 6 0 0 1 -38 -26H38A6 6 0 0 1 44 -20V-14Z" fill="${P.orange}"/>
<path d="M-34 -2H6M-34 8H-6" stroke="${P.mist2}" stroke-width="4" stroke-linecap="round"/>
<path d="M18 -4V18M23 -4V18M26 -4V18M31 -4V18M36 -4V18" stroke="${P.navy}" stroke-width="2"/>
</g>
${arm(100, 150, -32, "pinch")}
${dashes(330, 150, P.orange)}`,

  road: () => `
<rect y="110" width="400" height="115" fill="${P.greenLight}"/>
<path d="M150 226L188 110H212L250 226Z" fill="${P.mist2}"/>
<g fill="${P.paper}"><rect x="198" y="116" width="4" height="10"/><rect x="197" y="138" width="6" height="14"/><rect x="196" y="166" width="8" height="18"/><rect x="195" y="198" width="10" height="24"/></g>
${skyline(250, 110)}
<g transform="translate(222 172)"><rect x="-22" y="-6" width="44" height="18" rx="6" fill="${P.orange}"/><path d="M-14 -6L-8 -18H8L14 -6Z" fill="${P.orangeDark}"/><circle cx="-12" cy="12" r="5" fill="${P.navy}"/><circle cx="12" cy="12" r="5" fill="${P.navy}"/></g>
<path d="M312 226V110" stroke="${P.navy}" stroke-width="6"/>
<rect x="296" y="40" width="32" height="78" rx="8" fill="${P.navy}"/>
<circle cx="312" cy="56" r="9" fill="${P.red}"/><circle cx="312" cy="79" r="9" fill="${P.gold}" opacity=".35"/><circle cx="312" cy="102" r="9" fill="${P.green}" opacity=".35"/>
<path d="M92 226V122" stroke="${P.navy}" stroke-width="6" stroke-linecap="round"/>
<circle cx="92" cy="100" r="25" fill="${P.orange}"/><circle cx="92" cy="100" r="16" fill="none" stroke="${P.paper}" stroke-width="5"/>
${arm(92, 166, -8, "grip")}
${dashes(150, 40, P.indigoLight)}`,

  election: () => `
${crowd(286, 214, 5)}
<g fill="${P.orange}"><rect x="290" y="116" width="26" height="18" rx="2"/><rect x="344" y="108" width="26" height="18" rx="2"/></g>
<path d="M303 134V160M357 126V156" stroke="${P.mist2}" stroke-width="3"/>
<path d="M30 116H92L86 204H36Z" fill="${P.mist2}"/><path d="M61 116V92" stroke="${P.navy}" stroke-width="3"/><rect x="55" y="82" width="12" height="14" rx="6" fill="${P.navy}"/>
<rect x="104" y="196" width="230" height="10" rx="3" fill="${P.mist2}"/>
<rect x="148" y="120" width="116" height="76" rx="6" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<rect x="142" y="110" width="128" height="14" rx="4" fill="${P.mist}"/>
<rect x="186" y="114" width="40" height="5" rx="2" fill="${P.navy}"/>
<circle cx="206" cy="160" r="18" fill="${P.indigo}"/>
<path d="M196 168V156M202 168V154M210 168V154M216 168V156M193 170H219M194 152H218" stroke="${P.paper}" stroke-width="2.4"/>
<g transform="translate(208 90) rotate(8)"><rect x="-17" y="-26" width="34" height="42" rx="3" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/><path d="M-8 -6l6 6l12 -13" stroke="${P.orange}" stroke-width="4" fill="none" stroke-linecap="round"/></g>
${arm(214, 66, 128, "pinch")}
${dashes(110, 60)}${dashes(310, 60, P.indigoLight)}`,

  parliament: () => `
<g fill="${P.mist2}">
<rect x="58" y="112" width="284" height="80"/>
<path d="M150 112Q150 42 200 42Q250 42 250 112Z"/>
<rect x="164" y="98" width="72" height="14"/>
<rect x="196" y="24" width="8" height="20"/>
</g>
<path d="M204 24H226L220 31L226 38H204Z" fill="${P.orange}"/>
<g fill="${P.mist}">${[74, 104, 134, 250, 280, 310].map((x) => `<rect x="${x}" y="126" width="14" height="66"/>`).join("")}</g>
<rect x="44" y="190" width="312" height="10" fill="${P.mist2}"/>
<g transform="translate(246 172) rotate(-6)">
<rect x="-64" y="-38" width="128" height="76" rx="4" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M-50 -22H40M-50 -10H48M-50 2H30M-50 14H20" stroke="${P.mist2}" stroke-width="4" stroke-linecap="round"/>
<path d="M34 22L28 40M46 22L52 40" stroke="${P.orange}" stroke-width="5"/>
<circle cx="40" cy="18" r="12" fill="${P.orange}"/><circle cx="40" cy="18" r="6" fill="${P.orangeDark}"/>
</g>
<path d="M304 98L262 156" stroke="${P.navy}" stroke-width="8" stroke-linecap="round"/>
<path d="M266 150L256 166L270 158Z" fill="${P.gold}"/>
${arm(292, 116, 132, "pinch")}
${dashes(40, 40, P.indigoLight)}`,

  rally: () => `
${crowd(18, 226, 9)}
<g>
<path d="M60 160V96" stroke="${P.mist2}" stroke-width="3"/><path d="M60 96L96 104L60 114Z" fill="${P.orange}"/>
<path d="M140 166V90" stroke="${P.mist2}" stroke-width="3"/><path d="M140 90L174 98L140 108Z" fill="${P.indigo}"/>
<path d="M214 158V100" stroke="${P.mist2}" stroke-width="3"/><path d="M214 100L248 108L214 118Z" fill="${P.orange}"/>
</g>
<path d="M330 54A30 30 0 0 1 330 102M342 42A46 46 0 0 1 342 114" stroke="${P.orange}" stroke-width="4" fill="none" stroke-linecap="round" transform="translate(-14 0)"/>
<rect x="292" y="50" width="36" height="52" rx="18" fill="${P.navy}"/>
<path d="M296 66H324M294 78H326M296 90H324" stroke="${P.indigoLight}" stroke-width="2"/>
<rect x="290" y="100" width="40" height="8" rx="3" fill="${P.orange}"/>
<rect x="300" y="106" width="20" height="70" rx="8" fill="${P.indigoDark}"/>
${arm(310, 146, 188, "grip", 1, true)}
${dashes(250, 34, P.indigoLight)}`,

  welfare: () => `
<g fill="${P.mist2}"><rect x="270" y="74" width="110" height="80"/><path d="M262 76L325 44L388 76Z"/></g>
<g fill="${P.mist}">${[284, 312, 340].map((x) => `<rect x="${x}" y="90" width="16" height="64"/>`).join("")}</g>
<path d="M325 44V18" stroke="${P.navy}" stroke-width="3"/><path d="M325 18H346L340 25L346 32H325Z" fill="${P.orange}"/>
<path d="M44 206Q38 152 66 140H108Q134 152 128 206Z" fill="#E6D2AE"/><path d="M62 142Q86 132 112 142" stroke="${P.earth}" stroke-width="4" fill="none"/>
${rupeeCoin(108, 200, 18)}
<g transform="translate(206 168) rotate(-4)">
<rect x="-74" y="-46" width="148" height="92" rx="4" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M-60 -30H40M-60 -16H50M-60 -2H10M-60 12H0" stroke="${P.mist2}" stroke-width="4" stroke-linecap="round"/>
<circle cx="36" cy="16" r="19" fill="none" stroke="${P.orange}" stroke-width="3.5"/>
<path d="M26 16l7 7l13 -14" stroke="${P.orange}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
</g>
<circle cx="250" cy="74" r="13" fill="${P.indigo}"/>
<rect x="245" y="84" width="10" height="34" fill="${P.indigoDark}"/>
<rect x="228" y="116" width="44" height="13" rx="3" fill="${P.navy}"/>
<rect x="232" y="129" width="36" height="4" fill="${P.orange}"/>
${arm(250, 100, 186, "grip", 1, true)}
${dashes(150, 40, P.indigoLight)}`,

  economy: () => `
<path d="M28 96L70 70L104 84L150 40" stroke="${P.orangeLight}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M138 38H152V52" stroke="${P.orangeLight}" stroke-width="4" fill="none" stroke-linecap="round"/>
<g transform="translate(96 172) rotate(-6)">
<rect x="-62" y="-40" width="124" height="80" rx="4" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<g fill="${P.indigoLight}"><rect x="-46" y="0" width="14" height="24"/><rect x="-26" y="-14" width="14" height="38"/><rect x="-6" y="-4" width="14" height="28"/><rect x="14" y="-24" width="14" height="48" fill="${P.indigo}"/></g>
<path d="M-50 -28H30" stroke="${P.mist2}" stroke-width="4" stroke-linecap="round"/>
</g>
${rupeeCoin(330, 206, 26)}${rupeeCoin(330, 190, 26)}${rupeeCoin(330, 174, 26)}${rupeeCoin(290, 208, 20)}
<rect x="160" y="108" width="124" height="84" rx="10" fill="${P.indigo}"/>
<rect x="160" y="134" width="124" height="9" fill="${P.indigoDark}"/>
<rect x="212" y="128" width="20" height="20" rx="3" fill="${P.orange}"/>
<path d="M200 108V94Q200 88 206 88H238Q244 88 244 94V108" stroke="${P.navy}" stroke-width="7" fill="none"/>
${arm(222, 88, 98, "grip")}
${dashes(300, 70, P.indigoLight)}`,

  gold: () => {
    const bar = (x: number, y: number) => `<path d="M${x} ${y}H${x + 58}L${x + 50} ${y - 20}H${x + 8}Z" fill="${P.gold}"/><path d="M${x + 8} ${y - 20}H${x + 50}L${x + 46} ${y - 24}H${x + 12}Z" fill="#F4C766"/><path d="M${x} ${y}H${x + 58}V${y + 4}H${x}Z" fill="${P.goldDark}"/>`;
    const sparkle = (x: number, y: number, s: number) => `<path d="M${x} ${y - s}L${x + s * 0.3} ${y - s * 0.3}L${x + s} ${y}L${x + s * 0.3} ${y + s * 0.3}L${x} ${y + s}L${x - s * 0.3} ${y + s * 0.3}L${x - s} ${y}L${x - s * 0.3} ${y - s * 0.3}Z" fill="${P.gold}"/>`;
    return `
<path d="M40 70L84 50L118 62L170 26" stroke="${P.orangeLight}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M156 24H172V40" stroke="${P.orangeLight}" stroke-width="4" fill="none" stroke-linecap="round"/>
${bar(46, 206)}${bar(108, 206)}${bar(170, 206)}${bar(77, 182)}${bar(139, 182)}${bar(108, 158)}
${sparkle(64, 140, 10)}${sparkle(236, 150, 8)}${sparkle(350, 186, 9)}
<g transform="translate(330 120) rotate(14)"><path d="M-22 -14H14L26 0L14 14H-22Z" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/><circle cx="14" cy="0" r="3" fill="${P.mist2}"/><text x="-4" y="5" font-family="Arial,sans-serif" font-size="14" font-weight="700" text-anchor="middle" fill="${P.orangeDark}">₹</text></g>
<circle cx="262" cy="104" r="27" fill="${P.goldDark}"/><circle cx="260" cy="102" r="27" fill="${P.gold}"/><circle cx="260" cy="102" r="20" fill="none" stroke="${P.goldDark}" stroke-width="2.5"/>
<text x="260" y="111" font-family="Arial,sans-serif" font-size="24" font-weight="700" text-anchor="middle" fill="${P.paper}">₹</text>
${arm(282, 82, 132, "pinch")}`;
  },

  investigation: () => `
<g transform="rotate(-7 200 204)"><rect x="-20" y="192" width="440" height="20" fill="${P.gold}"/><g fill="${P.navy}">${Array.from({ length: 15 }, (_, i) => `<path d="M${-14 + i * 30} 192h12l-10 20h-12Z"/>`).join("")}</g></g>
<g transform="translate(140 118) rotate(-5)">
<rect x="-70" y="-60" width="130" height="110" rx="4" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M-56 -42H20M-56 -28H30M-56 30H0" stroke="${P.mist2}" stroke-width="4" stroke-linecap="round"/>
<rect x="-56" y="-14" width="40" height="34" rx="3" fill="${P.mist}"/>
</g>
<circle cx="190" cy="104" r="34" fill="${P.sky}" opacity=".7"/>
<g stroke="${P.indigo}" stroke-width="2.6" fill="none" stroke-linecap="round"><path d="M176 118Q172 96 190 88Q208 92 206 114"/><path d="M182 122Q178 100 190 96Q202 98 200 118"/><path d="M188 124Q186 108 192 104Q196 108 194 122"/><path d="M170 108Q172 84 190 80Q212 84 212 106"/></g>
<circle cx="190" cy="104" r="34" fill="none" stroke="${P.navy}" stroke-width="9"/>
<path d="M214 128L262 176" stroke="${P.navy}" stroke-width="13" stroke-linecap="round"/>
${arm(246, 160, 135, "grip")}
<path d="M30 36a22 22 0 0 1 44 0v10h-44Z" fill="${P.red}"/><rect x="24" y="46" width="56" height="10" rx="3" fill="${P.navy}"/>
<path d="M18 22l-10 -6M86 22l10 -6M52 6V-4" stroke="${P.red}" stroke-width="3" stroke-linecap="round"/>`,

  court: () => `
<g fill="${P.mist2}"><path d="M196 70L300 34L404 70Z"/><rect x="200" y="70" width="200" height="12"/></g>
<g fill="${P.mist}">${[212, 244, 276, 308, 340, 372].map((x) => `<rect x="${x}" y="82" width="14" height="110"/>`).join("")}</g>
<g stroke="${P.navy}" stroke-width="3" fill="none"><path d="M84 70V190M50 80H118M50 80L36 128M50 80L64 128M118 80L104 128M118 80L132 128"/></g>
<rect x="64" y="186" width="40" height="8" rx="3" fill="${P.navy}"/>
<circle cx="84" cy="68" r="6" fill="${P.gold}"/>
<path d="M30 128H70A20 10 0 0 1 30 128Z" fill="${P.gold}"/><path d="M98 128H138A20 10 0 0 1 98 128Z" fill="${P.gold}"/>
<ellipse cx="246" cy="186" rx="48" ry="9" fill="${P.indigoDark}"/><rect x="198" y="178" width="96" height="14" rx="5" fill="${P.indigo}"/>
<g transform="translate(240 150) rotate(-30)">
<rect x="0" y="-5" width="96" height="10" rx="5" fill="${P.earth}"/>
<rect x="-15" y="-30" width="30" height="60" rx="8" fill="${P.indigo}"/>
<rect x="-15" y="-22" width="30" height="7" fill="${P.orange}"/><rect x="-15" y="15" width="30" height="7" fill="${P.orange}"/>
</g>
${arm(297, 117, -120, "grip")}
${dashes(184, 120, P.orange, -30)}`,

  accident: () => `
<rect y="178" width="400" height="47" fill="${P.bgDeep}"/>
<path d="M10 204H46M86 204H122M162 204H198M238 204H274M314 204H350" stroke="${P.paper}" stroke-width="4"/>
<g transform="translate(18 104)">
<rect x="0" y="16" width="134" height="62" rx="8" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M94 16H118Q134 16 140 36L146 60V78H94Z" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M104 24H120Q130 24 134 40H104Z" fill="${P.indigoLight}"/>
<rect x="0" y="54" width="146" height="8" fill="${P.red}"/>
<path d="M40 28H52V38H62V50H52V60H40V50H30V38H40Z" fill="${P.red}" transform="translate(0 -4) scale(1 .9)"/>
<rect x="44" y="4" width="22" height="12" rx="4" fill="${P.red}"/>
<circle cx="32" cy="80" r="12" fill="${P.navy}"/><circle cx="112" cy="80" r="12" fill="${P.navy}"/>
</g>
<path d="M70 98l-6 -10M78 96V84M86 98l6 -10" stroke="${P.red}" stroke-width="3" stroke-linecap="round"/>
<path d="M292 206L336 134L380 206Z" fill="${P.orange}"/><path d="M308 196L336 150L364 196Z" fill="${P.paper}"/>
<rect x="332" y="162" width="8" height="20" rx="3" fill="${P.navy}"/><circle cx="336" cy="188" r="4.5" fill="${P.navy}"/>
<rect x="186" y="120" width="76" height="56" rx="8" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M218 132H230V142H240V154H230V164H218V154H208V142H218Z" fill="${P.orange}"/>
<path d="M208 120V108Q208 104 212 104H236Q240 104 240 108V120" stroke="${P.navy}" stroke-width="6" fill="none"/>
${arm(224, 104, 96, "grip")}`,

  fire: () => `
<rect x="40" y="70" width="130" height="140" fill="${P.mist2}"/>
<g fill="${P.mist}">${[56, 96, 136].map((x) => [90, 130, 170].map((y) => `<rect x="${x}" y="${y}" width="22" height="24"/>`).join("")).join("")}</g>
${cloud(110, 40, 1.1, P.mist)}
<path d="M88 112Q78 92 92 76Q94 90 104 92Q100 72 118 58Q116 80 128 90Q134 80 132 70Q148 90 140 112Z" fill="${P.orange}"/>
<path d="M100 112Q96 100 104 92Q108 100 114 100Q114 88 122 82Q124 96 130 102Q132 106 128 112Z" fill="${P.gold}"/>
<path d="M226 92Q190 90 150 104M226 98Q196 104 160 124M226 104Q200 116 178 140" stroke="${P.sky}" stroke-width="6" fill="none" stroke-linecap="round"/>
<rect x="262" y="104" width="44" height="100" rx="16" fill="${P.red}"/>
<rect x="268" y="138" width="32" height="34" rx="4" fill="${P.paper}"/><path d="M276 150H292M276 160H288" stroke="${P.mist2}" stroke-width="3"/>
<rect x="276" y="90" width="16" height="16" fill="${P.navy}"/>
<path d="M276 94Q250 86 232 96" stroke="${P.navy}" stroke-width="6" fill="none" stroke-linecap="round"/>
<path d="M270 86H302" stroke="${P.navy}" stroke-width="6" stroke-linecap="round"/>
${arm(288, 84, 92, "grip")}
${dashes(330, 170, P.orange)}`,

  education: () => `
<g fill="${P.mist2}"><rect x="262" y="96" width="124" height="96"/><path d="M252 98L324 56L396 98Z"/></g>
<g fill="${P.mist}"><rect x="312" y="150" width="24" height="42"/><rect x="276" y="112" width="20" height="20"/><rect x="352" y="112" width="20" height="20"/></g>
<path d="M324 56V24" stroke="${P.navy}" stroke-width="3"/><path d="M324 24H346L340 31L346 38H324Z" fill="${P.orange}"/>
<rect y="200" width="400" height="25" fill="${P.bgDeep}"/>
<rect x="70" y="176" width="150" height="24" rx="3" fill="${P.indigo}"/><rect x="78" y="180" width="134" height="6" fill="${P.paper}"/>
<rect x="84" y="152" width="128" height="24" rx="3" fill="${P.orange}"/><rect x="92" y="156" width="112" height="6" fill="${P.paper}"/>
<rect x="76" y="130" width="136" height="22" rx="3" fill="${P.mist2}"/><rect x="84" y="134" width="120" height="5" fill="${P.paper}"/>
<path d="M90 70L150 50L210 70L150 90Z" fill="${P.navy}"/>
<path d="M118 80V100Q150 115 182 100V80L150 90Z" fill="${P.indigoDark}"/>
<path d="M150 70L196 76V104" stroke="${P.orange}" stroke-width="3" fill="none"/><path d="M191 102H201L203 118H189Z" fill="${P.orange}"/>
${arm(210, 70, 196, "pinch", 1, true)}
${dashes(36, 40, P.indigoLight)}${dashes(240, 30)}`,

  exam: () => `
<rect y="186" width="400" height="39" fill="${P.bgDeep}"/>
<g transform="translate(184 128) rotate(-5)">
<rect x="-80" y="-72" width="160" height="144" rx="4" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<rect x="-80" y="-72" width="160" height="16" rx="4" fill="${P.indigo}"/>
${[-40, -12, 16, 44].map((y) => `<circle cx="-60" cy="${y}" r="7" fill="none" stroke="${P.mist2}" stroke-width="2.5"/><path d="M-46 ${y}H50" stroke="${P.mist2}" stroke-width="4" stroke-linecap="round"/>`).join("")}
<path d="M-65 -40l4 4l8 -9M-65 -12l4 4l8 -9M-65 16l4 4l8 -9" stroke="${P.orange}" stroke-width="3" fill="none" stroke-linecap="round"/>
</g>
<circle cx="56" cy="74" r="30" fill="${P.indigo}"/><circle cx="56" cy="74" r="22" fill="${P.paper}"/>
<path d="M56 74V60M56 74L66 80" stroke="${P.navy}" stroke-width="3" stroke-linecap="round"/>
<path d="M32 48l-8 -8M80 48l8 -8" stroke="${P.indigo}" stroke-width="7" stroke-linecap="round"/>
<g transform="translate(240 150) rotate(-48)"><rect x="0" y="-5" width="70" height="10" fill="${P.orange}"/><path d="M0 -5L-14 0L0 5Z" fill="#E7C79C"/><path d="M-9 -2L-14 0L-9 2Z" fill="${P.navy}"/><rect x="70" y="-5" width="10" height="10" fill="${P.mist2}"/></g>
${arm(268, 120, 150, "pinch", 1, true)}
${dashes(330, 170, P.indigoLight)}`,

  technology: () => `
<g stroke="${P.mist2}" stroke-width="3" fill="none"><path d="M20 60H90V110H140"/><path d="M20 160H70V130H120"/><path d="M380 40H320V90"/><path d="M380 180H330V150H300"/></g>
<g fill="${P.orange}"><circle cx="90" cy="60" r="5"/><circle cx="70" cy="160" r="5"/><circle cx="320" cy="40" r="5"/><circle cx="330" cy="180" r="5"/></g>
<rect x="36" y="88" width="44" height="44" rx="5" fill="${P.navy}"/><rect x="46" y="98" width="24" height="24" rx="3" fill="${P.indigoLight}"/>
<path d="M44 88V80M58 88V80M72 88V80M44 140V132M58 140V132M72 140V132" stroke="${P.navy}" stroke-width="3"/>
<g stroke="${P.orange}" stroke-width="4" fill="none" stroke-linecap="round"><path d="M286 64a28 28 0 0 1 40 0"/><path d="M276 52a42 42 0 0 1 60 0"/></g><circle cx="306" cy="76" r="4.5" fill="${P.orange}"/>
<g transform="translate(196 114) rotate(-8)">
<rect x="-36" y="-64" width="72" height="128" rx="11" fill="${P.navy}"/>
<rect x="-30" y="-55" width="60" height="106" rx="5" fill="${P.indigoLight}"/>
<g fill="${P.paper}"><rect x="-24" y="-46" width="20" height="20" rx="4"/><rect x="4" y="-46" width="20" height="20" rx="4" fill="${P.orange}"/><rect x="-24" y="-20" width="20" height="20" rx="4" fill="${P.orange}"/><rect x="4" y="-20" width="20" height="20" rx="4"/></g>
<path d="M-24 34L-10 22L2 28L22 8" stroke="${P.paper}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
</g>
${arm(234, 140, 188, "grip", 1, true)}`,

  health: () => `
<g fill="${P.mist2}"><rect x="250" y="70" width="140" height="122"/></g>
<g fill="${P.mist}">${[264, 300, 336].map((x) => [116, 152].map((y) => `<rect x="${x}" y="${y}" width="22" height="22"/>`).join("")).join("")}</g>
<circle cx="320" cy="92" r="16" fill="${P.paper}"/><path d="M315 82H325V87H330V97H325V102H315V97H310V87H315Z" fill="${P.orange}"/>
<path d="M0 130H60L72 104L88 158L102 118L112 130H170" stroke="${P.orange}" stroke-width="4" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M60 196Q40 176 60 160Q74 150 92 164Q120 186 150 168" stroke="${P.navy}" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="154" cy="166" r="10" fill="${P.mist2}" stroke="${P.navy}" stroke-width="3"/>
<rect x="180" y="152" width="40" height="52" rx="6" fill="${P.orange}"/><rect x="176" y="144" width="48" height="12" rx="4" fill="${P.paper}"/><rect x="186" y="166" width="28" height="20" rx="3" fill="${P.paper}"/>
<g transform="translate(234 90) rotate(-35)"><rect x="-26" y="-11" width="52" height="22" rx="11" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/><path d="M0 -11H15A11 11 0 0 1 15 11H0Z" fill="${P.orange}"/></g>
${arm(252, 76, 140, "pinch")}
${dashes(30, 40, P.indigoLight)}`,

  sports: () => `
${skyline(232, 190)}
<rect y="188" width="400" height="37" fill="${P.bgDeep}"/>
<circle cx="70" cy="178" r="26" fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"/>
<path d="M70 168L80 175L76 187H64L60 175Z" fill="${P.navy}"/><path d="M70 168V152M80 175L95 170M76 187L84 200M64 187L56 200M60 175L45 170" stroke="${P.navy}" stroke-width="2"/>
<circle cx="126" cy="194" r="20" fill="${P.orange}"/><path d="M106 194H146M126 174V214M112 180Q126 194 112 208M140 180Q126 194 140 208" stroke="${P.navy}" stroke-width="2" fill="none"/>
<g transform="translate(330 150) rotate(30)"><ellipse cx="0" cy="-30" rx="22" ry="28" fill="none" stroke="${P.indigo}" stroke-width="5"/><path d="M-12 -50V-10M0 -56V-4M12 -50V-10M-20 -30H20M-18 -42H18M-18 -18H18" stroke="${P.indigoLight}" stroke-width="1.5"/><rect x="-4" y="-2" width="8" height="40" rx="3" fill="${P.navy}"/></g>
<path d="M174 40H246V62Q246 104 210 110Q174 104 174 62Z" fill="${P.orange}"/>
<path d="M174 50Q150 50 152 70Q154 86 176 90M246 50Q270 50 268 70Q266 86 244 90" stroke="${P.orange}" stroke-width="6" fill="none"/>
<path d="M210 58L215 70H228L218 78L222 90L210 83L198 90L202 78L192 70H205Z" fill="${P.paper}"/>
<rect x="202" y="108" width="16" height="44" fill="${P.orangeDark}"/>
<rect x="186" y="150" width="48" height="12" rx="3" fill="${P.navy}"/><rect x="180" y="162" width="60" height="12" rx="3" fill="${P.indigoDark}"/>
${arm(210, 130, 196, "grip", 1, true)}
${dashes(150, 40, P.indigoLight)}${dashes(280, 30)}`,

  cricket: () => `
<rect y="176" width="400" height="49" fill="${P.greenLight}"/>
<rect x="40" y="172" width="150" height="20" fill="${P.bgDeep}"/>
<g fill="${P.paper}" stroke="${P.mist2}" stroke-width="2"><rect x="62" y="104" width="8" height="84" rx="2"/><rect x="78" y="104" width="8" height="84" rx="2"/><rect x="94" y="104" width="8" height="84" rx="2"/></g>
<path d="M60 102H80M84 102H104" stroke="${P.gold}" stroke-width="5" stroke-linecap="round"/>
<path d="M184 66H214M192 80H226M184 52H206" stroke="${P.orangeLight}" stroke-width="3" stroke-linecap="round"/>
<circle cx="166" cy="64" r="13" fill="${P.red}"/><path d="M158 54Q170 64 160 76M164 52Q176 64 166 76" stroke="${P.paper}" stroke-width="1.6" fill="none"/>
<g transform="translate(232 126) rotate(40)">
<rect x="-15" y="-4" width="30" height="92" rx="7" fill="#E7C79C"/><path d="M-4 0V84" stroke="#D2AE7E" stroke-width="3"/>
<rect x="-5" y="-58" width="10" height="56" rx="4" fill="${P.indigo}"/>
</g>
${arm(253, 99, -140, "grip")}
${dashes(330, 40, P.indigoLight)}`,

  farm: () => `
${sun(320, 54, 22)}
<path d="M0 132Q100 104 200 124T400 112V225H0Z" fill="${P.greenLight}"/>
<g stroke="${P.green}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"><path d="M0 160Q120 134 240 152T400 144"/><path d="M0 184Q120 160 240 178T400 170"/><path d="M0 208Q120 186 240 204T400 196"/></g>
<g stroke="${P.goldDark}" stroke-width="2.5" fill="none"><path d="M40 132Q42 100 30 80M56 130Q56 96 66 76M70 128Q74 104 86 92"/></g>
<g fill="${P.gold}"><ellipse cx="30" cy="80" rx="4" ry="9"/><ellipse cx="66" cy="76" rx="4" ry="9"/><ellipse cx="86" cy="92" rx="4" ry="8"/></g>
<path d="M178 132Q206 112 236 132Z" fill="${P.earth}"/>
<path d="M207 124V84" stroke="${P.greenDark}" stroke-width="4" stroke-linecap="round"/>
<path d="M207 100Q184 96 178 76Q202 76 207 98Z" fill="${P.green}"/><path d="M207 92Q226 84 236 64Q212 64 207 90Z" fill="${P.greenDark}"/>
${arm(207, 136, 192, "open", 1.1, true)}
${dashes(130, 40, P.orange)}`,

  temple: () => `
<g fill="${P.mist2}">
<path d="M236 196H372L362 160H246Z"/><path d="M248 160H360L350 128H258Z"/><path d="M260 128H348L340 100H268Z"/><path d="M270 100H338L330 76H278Z"/><path d="M280 76H328L322 56H286Z"/>
<path d="M286 56Q304 32 322 56Z"/>
</g>
<path d="M304 36V22" stroke="${P.gold}" stroke-width="4"/><circle cx="304" cy="20" r="4" fill="${P.gold}"/>
<g fill="${P.mist}"><rect x="290" y="168" width="28" height="28" rx="12"/>${[260, 286, 312, 338].map((x) => `<rect x="${x}" y="136" width="8" height="16"/>`).join("")}</g>
<path d="M0 14Q60 34 120 14Q180 34 240 14" stroke="${P.greenDark}" stroke-width="2" fill="none"/>
<g fill="${P.orange}">${[20, 44, 68, 92, 116, 140, 164, 188, 212].map((x, i) => `<circle cx="${x}" cy="${18 + Math.sin((i / 8) * Math.PI) * 6}" r="5"/>`).join("")}</g>
<g fill="${P.orangeLight}">${[0, 1, 2, 3, 4].map((i) => [0, 1, 2].map((j) => `<circle cx="${40 + i * 24}" cy="${172 + j * 18}" r="2.5"/>`).join("")).join("")}</g>
<path d="M52 172Q64 160 76 172Q88 184 100 172Q112 160 124 172M52 190Q64 202 76 190Q88 178 100 190Q112 202 124 190" stroke="${P.orange}" stroke-width="2" fill="none"/>
<path d="M148 112Q176 132 204 112Z" fill="${P.orange}"/><ellipse cx="176" cy="112" rx="28" ry="5" fill="${P.orangeDark}"/>
<path d="M176 108Q166 92 176 72Q186 92 176 108Z" fill="${P.gold}"/><path d="M176 106Q171 96 176 86Q181 96 176 106Z" fill="${P.paper}"/>
${arm(176, 124, -8, "open", 1.1)}
${dashes(214, 60)}`,

  local: () => `
<path d="M66 92L148 72L230 92L312 72L334 192L252 212L170 192L88 212Z" fill="${P.paper}"/>
<path d="M148 72L170 192L88 212L66 92Z" fill="${P.bgDeep}"/><path d="M312 72L334 192L252 212L230 92Z" fill="${P.bgDeep}"/>
<g stroke="${P.mist2}" stroke-width="4" fill="none" stroke-linecap="round"><path d="M76 140L320 118"/><path d="M120 86L140 204"/><path d="M280 80L300 200"/><path d="M80 176L326 160"/></g>
<path d="M70 118Q140 104 170 150T330 140" stroke="${P.indigoLight}" stroke-width="6" fill="none"/>
<path d="M240 172l12 -8l12 10l-12 8Z" fill="${P.greenLight}"/>
<ellipse cx="220" cy="168" rx="16" ry="5" fill="${P.mist2}"/>
<path d="M220 164C206 146 198 134 198 120A22 22 0 0 1 242 120C242 134 234 146 220 164Z" fill="${P.indigo}"/>
<circle cx="220" cy="120" r="8" fill="${P.paper}"/>
${arm(224, 100, 122, "pinch")}
${dashes(110, 40, P.orange)}${dashes(350, 200, P.indigoLight)}`,

  broadcast: () => `
<g stroke="${P.navy}" stroke-width="3" fill="none"><path d="M64 210L90 90L116 210M72 170H108M78 140H102M84 114H96M72 170L102 140M108 170L78 140"/></g>
<circle cx="90" cy="86" r="6" fill="${P.orange}"/>
<g stroke="${P.orange}" stroke-width="3.5" fill="none" stroke-linecap="round"><path d="M70 66a28 28 0 0 0 0 40M110 66a28 28 0 0 1 0 40M58 54a44 44 0 0 0 0 64M122 54a44 44 0 0 1 0 64"/></g>
<g stroke="${P.indigoLight}" stroke-width="4" fill="none" stroke-linecap="round"><path d="M160 70a40 40 0 0 0 0 56M256 70a40 40 0 0 1 0 56"/></g>
<rect x="184" y="48" width="48" height="72" rx="24" fill="${P.navy}"/>
<path d="M188 66H228M186 80H230M186 94H230M188 108H228" stroke="${P.indigoLight}" stroke-width="2"/>
<rect x="182" y="116" width="52" height="10" rx="4" fill="${P.orange}"/>
<rect x="196" y="124" width="24" height="76" rx="9" fill="${P.indigoDark}"/>
${arm(208, 170, 190, "grip", 1, true)}
${dashes(300, 40)}${dashes(330, 170, P.indigoLight)}`,

  power: () => `
<path d="M80 226V34" stroke="${P.navy}" stroke-width="7"/>
<path d="M50 50H110M56 74H104" stroke="${P.navy}" stroke-width="5" stroke-linecap="round"/>
<g fill="${P.indigoLight}"><rect x="52" y="40" width="6" height="10"/><rect x="77" y="40" width="6" height="10"/><rect x="102" y="40" width="6" height="10"/></g>
<g stroke="${P.mist2}" stroke-width="2.5" fill="none"><path d="M55 44Q220 90 410 40"/><path d="M80 44Q240 100 410 64"/><path d="M105 44Q260 108 410 88"/></g>
<path d="M140 120L126 146H138L130 170L156 136H142L150 120Z" fill="${P.orange}"/>
<g stroke="${P.gold}" stroke-width="3.5" stroke-linecap="round"><path d="M250 50V36M286 62l10 -10M214 62l-10 -10M298 96h14M188 96h-14"/></g>
<circle cx="250" cy="96" r="34" fill="#FBE3A6"/>
<path d="M238 104Q244 84 250 104Q256 84 262 104" stroke="${P.orange}" stroke-width="3" fill="none"/>
<path d="M238 106V126M262 106V126" stroke="${P.mist2}" stroke-width="2"/>
<rect x="234" y="124" width="32" height="10" rx="3" fill="${P.mist2}"/><rect x="236" y="134" width="28" height="22" rx="4" fill="${P.navy}"/>
<path d="M236 140H264M236 148H264" stroke="${P.indigoLight}" stroke-width="2"/>
${arm(250, 146, 192, "grip", 1, true)}`,

  water: () => `
<path d="M280 180Q320 120 360 180Z" fill="${P.mist2}"/><path d="M330 180Q360 136 396 180Z" fill="${P.mist}"/>
<rect y="196" width="400" height="29" fill="${P.bgDeep}"/>
<path d="M0 70H150Q172 70 172 92V104" stroke="${P.mist2}" stroke-width="18" fill="none"/>
<rect x="162" y="100" width="20" height="10" rx="3" fill="${P.handDark}"/>
<rect x="132" y="46" width="40" height="9" rx="4" fill="${P.navy}"/><rect x="148" y="52" width="8" height="16" fill="${P.navy}"/>
<g fill="${P.indigoLight}"><path d="M172 118Q166 128 172 132Q178 128 172 118Z"/><path d="M172 142Q166 152 172 156Q178 152 172 142Z"/></g>
<path d="M136 206Q116 180 138 160Q148 152 156 152H188Q196 152 206 160Q228 180 208 206Z" fill="${P.orange}"/>
<rect x="150" y="146" width="44" height="10" rx="4" fill="${P.orangeDark}"/>
<path d="M140 178Q172 186 204 178" stroke="${P.orangeLight}" stroke-width="3" fill="none"/>
<path d="M300 40Q284 62 300 72Q316 62 300 40Z" fill="${P.indigo}"/>
${arm(152, 50, 96, "grip")}
${dashes(240, 70, P.indigoLight)}`,

  fishing: () => `
<path d="M300 150A44 44 0 0 1 388 150Z" fill="${P.orange}" opacity=".85"/>
${waves(150, P.indigoLight)}${waves(176, P.indigo)}${waves(202, P.indigoDark)}
<path d="M40 146H176L158 170H60Z" fill="${P.orange}"/><rect x="76" y="122" width="50" height="24" rx="3" fill="${P.paper}"/>
<path d="M108 122V74" stroke="${P.navy}" stroke-width="3"/><path d="M108 76L134 86L108 96Z" fill="${P.paper}"/>
<g stroke="${P.navy}" stroke-width="2.5" fill="none" stroke-linecap="round"><path d="M190 40q8 -8 16 0q8 -8 16 0"/><path d="M236 64q6 -6 12 0q6 -6 12 0"/></g>
<path d="M174 210L330 34" stroke="${P.navy}" stroke-width="5" stroke-linecap="round"/>
<path d="M330 34V150" stroke="${P.navy}" stroke-width="1.5"/>
<path d="M318 156Q330 144 344 156Q330 168 318 156ZM344 156L352 148V164Z" fill="${P.paper}"/>
${arm(214, 165, -135, "grip")}`,

  wildlife: () => `
<path d="M0 150L70 84L130 140L196 70L280 150Z" fill="${P.mist}"/>
<rect y="150" width="400" height="75" fill="${P.greenLight}"/>
<g fill="${P.green}"><path d="M300 160L326 92L352 160Z"/><path d="M338 166L366 80L394 166Z"/><path d="M18 172L40 116L62 172Z"/></g>
<g fill="${P.greenDark}"><rect x="323" y="158" width="6" height="14"/><rect x="363" y="164" width="6" height="14"/><rect x="37" y="170" width="6" height="12"/></g>
<g fill="${P.mist2}">
<ellipse cx="116" cy="150" rx="40" ry="26"/>
<circle cx="150" cy="138" r="20"/>
<path d="M164 144Q178 156 172 178Q170 184 176 186" stroke="${P.mist2}" stroke-width="9" fill="none" stroke-linecap="round"/>
<rect x="88" y="160" width="14" height="30" rx="4"/><rect x="118" y="160" width="14" height="30" rx="4"/><rect x="138" y="152" width="12" height="36" rx="4"/>
</g>
<ellipse cx="140" cy="138" rx="12" ry="16" fill="${P.mist}"/>
<circle cx="154" cy="132" r="2.5" fill="${P.navy}"/>
<g fill="${P.indigo}">${[[214, 206], [244, 194], [274, 204], [304, 190]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="6"/><circle cx="${x - 7}" cy="${y - 9}" r="2.6"/><circle cx="${x - 2}" cy="${y - 12}" r="2.6"/><circle cx="${x + 4}" cy="${y - 12}" r="2.6"/><circle cx="${x + 9}" cy="${y - 9}" r="2.6"/>`).join("")}</g>
<rect x="222" y="62" width="26" height="54" rx="10" fill="${P.navy}"/><rect x="254" y="62" width="26" height="54" rx="10" fill="${P.navy}"/>
<rect x="244" y="74" width="14" height="22" fill="${P.indigoDark}"/>
<g fill="${P.indigoLight}"><ellipse cx="235" cy="64" rx="11" ry="5"/><ellipse cx="267" cy="64" rx="11" ry="5"/></g>
${arm(262, 104, 196, "grip", 1, true)}
${dashes(200, 30, P.orange)}`,
} satisfies Record<string, () => string>;

export type IllustrationKey = keyof typeof SCENES;

export const ILLUSTRATION_KEYS = Object.keys(SCENES) as IllustrationKey[];

export function isIllustrationKey(value: string): value is IllustrationKey {
  return Object.prototype.hasOwnProperty.call(SCENES, value);
}

const LABELS: Record<IllustrationKey, string> = {
  rain: "Rain umbrella illustration",
  flood: "Flood rescue illustration",
  storm: "Storm warning illustration",
  heat: "Heatwave illustration",
  train: "Train travel illustration",
  bus: "Bus transport illustration",
  flight: "Air travel illustration",
  road: "Road traffic illustration",
  election: "Election voting illustration",
  parliament: "Legislature illustration",
  rally: "Public rally illustration",
  welfare: "Government scheme illustration",
  economy: "Business and economy illustration",
  gold: "Gold price illustration",
  investigation: "Police investigation illustration",
  court: "Court verdict illustration",
  accident: "Accident response illustration",
  fire: "Fire response illustration",
  education: "Education illustration",
  exam: "Exam illustration",
  technology: "Technology illustration",
  health: "Health illustration",
  sports: "Sports trophy illustration",
  cricket: "Cricket illustration",
  farm: "Agriculture illustration",
  temple: "Temple and festival illustration",
  local: "Local news map illustration",
  broadcast: "News broadcast illustration",
  power: "Electricity illustration",
  water: "Drinking water illustration",
  fishing: "Fishing and coast illustration",
  wildlife: "Wildlife and forest illustration",
};

export function getIllustrationLabel(key: IllustrationKey): string {
  return LABELS[key];
}

export function renderIllustrationSvg(key: string): string | null {
  if (!isIllustrationKey(key)) return null;
  const body = SCENES[key]();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" width="800" height="450" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${LABELS[key]}"><rect width="400" height="225" fill="${P.bg}"/>${body}</svg>`;
}
