#!/usr/bin/env node
/**
 * Terminal-layout text wrapping demo (runnable with plain Node, no browser).
 *
 * Usage:  node demo-terminal-text.js
 *
 * Exercises ROT.Text in the terminal ("term") layout mode:
 *   1. the goblin sentence at widths 8 / 12 / 22, per line with its cell width;
 *   2. mixed Chinese/English sentences (English words must stay intact);
 *   3. color-marked text (a red span split across two lines stays red);
 *   4. forced newlines and kinsoku punctuation rules;
 *   5. a long English text compared against the pre-change (old) tokenizer,
 *      proving pure-English line breaking is byte-for-byte identical.
 */

const Text = require("./lib/text.js");
const OldText = require("./demo/baseline/text-old.js");

const TYPE_TEXT = Text.TYPE_TEXT;
const TYPE_NEWLINE = Text.TYPE_NEWLINE;
const TYPE_FG = Text.TYPE_FG;
const TYPE_BG = Text.TYPE_BG;

function cellWidth(str) {
	let w = 0;
	for (let ch of str) { w += Text.charWidth(ch); }
	return w;
}

/* render a token stream back into plain text, annotating color commands */
function renderTokens(tokens) {
	let lines = [];
	let current = "";
	let fg = "";
	let bg = "";

	for (let token of tokens) {
		switch (token.type) {
			case TYPE_TEXT: current += token.value; break;
			case TYPE_NEWLINE:
				lines.push({text: current, fg, bg});
				current = "";
			break;
			case TYPE_FG:
				fg = token.value;
				current += `%c{${token.value}}`;
			break;
			case TYPE_BG:
				bg = token.value;
				current += `%b{${token.value}}`;
			break;
		}
	}
	lines.push({text: current, fg, bg});
	return lines;
}

function printHeader(title) {
	console.log("\n" + "=".repeat(72));
	console.log(title);
	console.log("=".repeat(72));
}

function printWrapped(label, str, maxWidth) {
	printHeader(`${label}  (maxWidth=${maxWidth})`);
	let tokens = Text.tokenize(str, maxWidth, true);
	let measure = Text.measure(str, maxWidth, true);
	let lines = renderTokens(tokens);

	lines.forEach((line, i) => {
		let w = cellWidth(line.text.replace(/%[bc]\{[^}]*\}/g, ""));
		let marker = w > maxWidth ? "  <<< OVERFLOW!" : "";
		let color = line.fg ? ` fg=${line.fg}` : "";
		console.log(
			`line ${String(i+1).padStart(2)} | ${String(w).padStart(2)}/${maxWidth} cells${color} | ${line.text}${marker}`
		);
	});

	let maxSeen = Math.max(...lines.map(l => cellWidth(l.text.replace(/%[bc]\{[^}]*\}/g, ""))));
	console.log(`measure() => width=${measure.width}, height=${measure.height} ` +
		`(actual max line width=${maxSeen}, actual lines=${lines.length})`);
	if (measure.width !== maxSeen || measure.height !== lines.length) {
		console.log("!!! measure() does NOT match what drawText would draw");
	}
	if (maxSeen > maxWidth) {
		console.log("!!! width limit violated");
	}
}

/* ------------------------------------------------------------------ */
/* 1. the goblin sentence at the three required widths                 */
/* ------------------------------------------------------------------ */
const goblin =
	"地精弓箭手射中了你的左臂，你失去了七点生命。你感到一阵眩晕！" +
	"%c{red}然后毒素正在蔓延%c{}，快找解药。";

for (let w of [8, 12, 22]) {
	printWrapped("goblin battle log (Chinese, red toxin span)", goblin, w);
}

/* ------------------------------------------------------------------ */
/* 2. mixed Chinese / English: English words must not be split         */
/* ------------------------------------------------------------------ */
printWrapped("mixed text, word too long to fit (must hard-split Strength... wait, check)",
	"攻击力 Strength 加三，防御力 Defense 减一。", 10);

printWrapped("mixed text, normal width",
	"你获得了物品 Healing Potion 两瓶，回复 HP 五十点。", 16);

printWrapped("single English word longer than a whole line",
	"超强 Supercalifragilisticexpialidocious Buff", 8);

/* ------------------------------------------------------------------ */
/* 3. color formatting split across lines                              */
/* ------------------------------------------------------------------ */
printWrapped("red span broken over two lines, then reset to default",
	"普通文字%c{red}这一段红色的话太长了必须被拆到两行里面去才可以%c{}恢复默认色的尾巴", 12);

printWrapped("background color command mixed in",
	"开头%b{blue}蓝底标记跨越了换行的位置继续生效%b{}结尾文字", 10);

/* ------------------------------------------------------------------ */
/* 4. forced newlines and kinsoku punctuation                          */
/* ------------------------------------------------------------------ */
printWrapped("forced newline inside the text",
	"第一行是中文内容。\n第二行紧跟另一句话，还有逗号，看看效果。", 20);

printWrapped("closing punctuation must not start a line (width 12)",
	"地精弓箭手射中了你的左臂，你失去了七点生命。", 12);

printWrapped("opening quotes/brackets must not end a line",
	"提示「这里面的内容非常非常长一定会被换行好几次」结束。", 12);

printWrapped("ideographic space (U+3000) behaves like a breakable space",
	"中文段落　空格断开　后面还有一句话继续。", 8);

/* ------------------------------------------------------------------ */
/* 5. long English: old tokenizer vs new terminal tokenizer            */
/* ------------------------------------------------------------------ */
printHeader("pure English regression: old tokenizer vs new term tokenizer");
const english = [
	"The goblin archer fires a crooked arrow at you. It hits your left arm.",
	"You lose seven hit points and feel a sudden wave of dizziness.",
	"Poison is spreading through your veins — find an antidote quickly!",
	"Strength +3, Dexterity +1, current HP 42/100, inventory nearly full.",
	"Supercalifragilisticexpialidocious words must still hard-break when alone."
].join(" ");

let identical = true;
for (let w of [10, 20, 30, 40, 60]) {
	let oldTokens = OldText.tokenize(english, w);
	let newTokens = Text.tokenize(english, w, true);
	let oldLines = renderTokens(oldTokens).map(l => l.text);
	let newLines = renderTokens(newTokens).map(l => l.text);
	let same = JSON.stringify(oldLines) === JSON.stringify(newLines);
	identical = identical && same;
	console.log(`width ${String(w).padStart(2)}: ${same ? "identical" : "DIFFERENT"} ` +
		`(${oldLines.length} vs ${newLines.length} lines)`);
	if (!same) {
		let n = Math.max(oldLines.length, newLines.length);
		for (let i=0;i<n;i++) {
			if (oldLines[i] !== newLines[i]) {
				console.log(`  old[${i}]: ${JSON.stringify(oldLines[i])}`);
				console.log(`  new[${i}]: ${JSON.stringify(newLines[i])}`);
			}
		}
	}
}

/* also verify the non-term path itself is untouched: new tokenize(..., false)
   must equal the old tokenizer for English input */
for (let w of [10, 20, 30, 40, 60]) {
	let oldTokens = OldText.tokenize(english, w);
	let defaultTokens = Text.tokenize(english, w);
	if (JSON.stringify(oldTokens) !== JSON.stringify(defaultTokens)) {
		identical = false;
		console.log(`width ${w}: non-term token stream changed!`);
	}
}
console.log(identical ?
	"PASS: pure-English wrapping is unchanged in every layout path." :
	"FAIL: pure-English wrapping changed!");

/* measure() must agree with the actual drawn cell geometry, even unconstrained */
printHeader("measure() consistency spot checks");
for (let [s, w] of [[goblin, 22], ["abc 中文 def", 100], ["a".repeat(50), 10]]) {
	let m = Text.measure(s, w, true);
	let lines = renderTokens(Text.tokenize(s, w, true));
	let actualW = Math.max(...lines.map(l => cellWidth(l.text.replace(/%[bc]\{[^}]*\}/g, ""))));
	let ok = m.width === actualW && m.height === lines.length;
	console.log(`${ok ? "PASS" : "FAIL"} measure=${JSON.stringify(m)} actual=${JSON.stringify({width: actualW, height: lines.length})}`);
}
