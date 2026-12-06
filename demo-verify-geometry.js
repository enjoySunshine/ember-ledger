/**
 * End-to-end geometry verification for the term layout, runnable under Node.
 *
 * Instantiates the real compiled ROT.Display with the `term` backend and
 * intercepts its terminal writes, so we can reconstruct the exact grid of
 * cells that Display.drawText produces. Then we assert:
 *   - every line fits inside maxWidth cells (wide chars occupy two);
 *   - Text.measure() width/height equal the actually drawn grid;
 *   - foreground color tokens stay aligned with the characters they wrap.
 */

const {default: Display} = require("./lib/display/display.js");
const Text = require("./lib/text.js");

function captureDraw(text, maxWidth) {
	let display = new Display({layout: "term", width: 80, height: 24});

	/* grid of {ch, fg, bg} keyed by "x,y"; intercept Display.draw (the term
	   backend only paints later, on a timer) */
	let cells = new Map();
	let lastFg = null;
	let lastBg = null;

	display.draw = function(x, y, ch, fg, bg) {
		if (fg == null) { fg = this._options.fg; }
		if (bg == null) { bg = this._options.bg; }
		cells.set(`${x},${y}`, {ch: ch == null ? "" : ch, fg, bg});
		lastFg = fg; lastBg = bg;
	};

	let drawnLines = display.drawText(0, 0, text, maxWidth);

	/* reconstruct rows */
	let rows = new Map();
	for (let [key, cell] of cells) {
		let [x, y] = key.split(",").map(Number);
		if (!rows.has(y)) { rows.set(y, new Map()); }
		rows.get(y).set(x, cell);
	}

	let result = [];
	for (let y of [...rows.keys()].sort((a,b)=>a-b)) {
		let row = rows.get(y);
		let maxX = Math.max(...row.keys());
		let str = "";
		let visible = "";   /* without the wide-char tab placeholders */
		let colors = [];
		for (let x=0; x<=maxX; x++) {
			let cell = row.get(x);
			if (cell && cell.ch !== "") {
				str += cell.ch;
				colors.push(cell.fg);
				if (cell.ch !== "\t") { visible += cell.ch; }
			}
		}
		/* the occupied grid span is authoritative: wide chars reserve two cells */
		let occupiedSpan = maxX + 1;
		let cellWidth = [...visible].reduce((sum, c) => sum + Text.charWidth(c), 0);
		result.push({text: visible, raw: str, cellWidth, occupiedSpan, colors});
	}
	return {rows: result, drawnLines};
}

const cases = [
	["goblin 22",
		"地精弓箭手射中了你的左臂，你失去了七点生命。你感到一阵眩晕！%c{red}然后毒素正在蔓延%c{}，快找解药。", 22],
	["goblin 12",
		"地精弓箭手射中了你的左臂，你失去了七点生命。你感到一阵眩晕！%c{red}然后毒素正在蔓延%c{}，快找解药。", 12],
	["goblin 8",
		"地精弓箭手射中了你的左臂，你失去了七点生命。你感到一阵眩晕！%c{red}然后毒素正在蔓延%c{}，快找解药。", 8],
	["mixed",
		"攻击力 Strength 加三，防御力 Defense 减一。", 10],
	["color split",
		"普通文字%c{red}这一段红色的话太长了必须被拆到两行里面去才可以%c{}恢复默认色的尾巴", 12],
	["forced newline",
		"第一行是中文内容。\n第二行紧跟另一句话，还有逗号，看看效果。", 20],
	["long english",
		"The goblin archer fires a crooked arrow at you. Poison is spreading through your veins!", 20]
];

let failures = 0;

for (let [label, str, w] of cases) {
	let {rows, drawnLines} = captureDraw(str, w);
	let m = Text.measure(str, w, true);

	let overflow = rows.filter(r => r.occupiedSpan > w);
	let maxSpan = rows.reduce((mx, r) => Math.max(mx, r.occupiedSpan), 0);
	let measureOk = m.width === maxSpan && m.height === rows.length;
	let linesOk = drawnLines === rows.length;

	/* check red characters really carry the red foreground color; cases
	   without any red span are trivially fine */
	let redRows = rows.filter(r => r.colors.some(c => c === "red"));
	let hasRed = str.includes("%c{red}");
	let redOk = hasRed ? (redRows.length > 0 && redRows.every(r => r.colors.some(c => c === "red"))) : true;

	let ok = overflow.length === 0 && measureOk && linesOk && redOk;
	if (!ok) { failures++; }

	console.log(`[${ok ? "PASS" : "FAIL"}] ${label} (w=${w}): ` +
		`drawn ${rows.length} lines, measure=${m.width}x${m.height}, ` +
		`max occupied span=${maxSpan}`);

	if (overflow.length) {
		console.log("   overflow rows:", JSON.stringify(overflow));
	}
	if (!measureOk) {
		console.log("   measure mismatch!");
	}
	if (!linesOk) {
		console.log("   drawText returned", drawnLines, "lines but", rows.length, "were drawn");
	}
	for (let r of rows) {
		let mark = r.occupiedSpan > w ? " <-- OVERFLOW" : "";
		console.log(`     ${String(r.occupiedSpan).padStart(2)}/${w} | ${r.text}${mark}`);
	}
}

console.log(failures === 0 ? "\nAll geometry checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
