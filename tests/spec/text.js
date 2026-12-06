describe("Text", function() {
	describe("line breaking", function() {
		var A100 = new Array(101).join("A");
		var B100 = new Array(101).join("B");

		it("should not break when not requested", function() {
			var size = ROT.Text.measure(A100);
			expect(size.width).toEqual(A100.length);
			expect(size.height).toEqual(1);
		});

		it("should break when max length requested", function() {
			var size = ROT.Text.measure(A100, 30);
			expect(size.height).toEqual(4);
		});

		it("should break at explicit newlines", function() {
			var size = ROT.Text.measure("a\nb\nc");
			expect(size.height).toEqual(3);
		});

		it("should break at explicit newlines AND max length", function() {
			var size = ROT.Text.measure(A100 + B100, 30);
			expect(size.height).toEqual(7);

			var size = ROT.Text.measure(A100 + "\n" + B100, 30);
			expect(size.height).toEqual(8);
		});

		it("should break at space", function() {
			var size = ROT.Text.measure(A100 + " " + B100, 30);
			expect(size.height).toEqual(8);
		});

		it("should not break at nbsp", function() {
			var size = ROT.Text.measure(A100 + String.fromCharCode(160) + B100, 30);
			expect(size.height).toEqual(7);
		});

		it("should not break when text is short", function() {
			var size = ROT.Text.measure("aaa bbb", 7);
			expect(size.width).toEqual(7);
			expect(size.height).toEqual(1);
		});

		it("should adjust resulting width", function() {
			var size = ROT.Text.measure("aaa bbb", 6);
			expect(size.width).toEqual(3);
			expect(size.height).toEqual(2);
		});

		it("should adjust resulting width even without breaks", function() {
			var size = ROT.Text.measure("aaa ", 6);
			expect(size.width).toEqual(3);
			expect(size.height).toEqual(1);
		});

		it("should remove unnecessary spaces around newlines", function() {
			var size = ROT.Text.measure("aaa  \n  bbb");
			expect(size.width).toEqual(3);
			expect(size.height).toEqual(2);
		});

		it("should remove unnecessary spaces at the beginning", function() {
			var size = ROT.Text.measure("   aaa    bbb", 3);
			expect(size.width).toEqual(3);
			expect(size.height).toEqual(2);
		});

		it("should remove unnecessary spaces at the end", function() {
			var size = ROT.Text.measure("aaa    \nbbb", 3);
			expect(size.width).toEqual(3);
			expect(size.height).toEqual(2);
		});
	});

	describe("color formatting", function() {
		it("should not break with formatting part", function() {
			var size = ROT.Text.measure("aaa%c{x}bbb");
			expect(size.height).toEqual(1);
		});

		it("should correctly remove formatting", function() {
			var size = ROT.Text.measure("aaa%c{x}bbb");
			expect(size.width).toEqual(6);
		});

		it("should break independently on formatting - forced break", function() {
			var size = ROT.Text.measure("aaa%c{x}bbb", 3);
			expect(size.width).toEqual(3);
			expect(size.height).toEqual(2);
		});

		it("should break independently on formatting - forward break", function() {
			var size = ROT.Text.measure("aaa%c{x}b bb", 5);
			expect(size.width).toEqual(4);
			expect(size.height).toEqual(2);
		});

		it("should break independently on formatting - backward break", function() {
			var size = ROT.Text.measure("aa a%c{x}bbb", 5);
			expect(size.width).toEqual(4);
			expect(size.height).toEqual(2);
		});
	});

	describe("terminal layout (term)", function() {
		function lines(str, maxWidth) {
			var result = [];
			var current = "";
			var tokens = ROT.Text.tokenize(str, maxWidth, true);
			for (var i=0;i<tokens.length;i++) {
				var token = tokens[i];
				if (token.type === ROT.Text.TYPE_TEXT) {
					current += token.value;
				} else if (token.type === ROT.Text.TYPE_NEWLINE) {
					result.push(current);
					current = "";
				}
			}
			result.push(current);
			return result;
		}

		function cellWidth(str) {
			var sum = 0;
			for (var ch of str) { sum += ROT.Text.charWidth(ch); }
			return sum;
		}

		it("should count wide characters as two cells", function() {
			expect(ROT.Text.charWidth("a")).toEqual(1);
			expect(ROT.Text.charWidth("1")).toEqual(1);
			expect(ROT.Text.charWidth("中")).toEqual(2);
			expect(ROT.Text.charWidth("，")).toEqual(2);
			expect(ROT.Text.charWidth("。")).toEqual(2);
		});

		it("should never exceed the requested cell width", function() {
			var str = "地精弓箭手射中了你的左臂，你失去了七点生命。你感到一阵眩晕！";
			[8, 12, 22].forEach(function(maxWidth) {
				var ls = lines(str, maxWidth);
				ls.forEach(function(line) {
					expect(cellWidth(line)).toBeLessThanOrEqual(maxWidth);
				});
				var size = ROT.Text.measure(str, maxWidth, true);
				expect(size.height).toEqual(ls.length);
				expect(size.width).toEqual(Math.max.apply(null, ls.map(cellWidth)));
			});
		});

		it("should keep English words intact in mixed text", function() {
			var ls = lines("攻击力 Strength 加三，防御力 Defense 减一。", 10);
			ls.forEach(function(line) {
				expect(line).not.toMatch(/Strength[^ ]/);
			});
			expect(ls).toContain("Strength");
			expect(ls).toContain("Defense");
		});

		it("should hard-split a single word wider than the whole line", function() {
			var word = "Supercalifragilisticexpialidocious";
			var ls = lines("超强 " + word, 8);
			ls.forEach(function(line) { expect(cellWidth(line)).toBeLessThanOrEqual(8); });
			/* every piece but the last of the split word must be exactly 8 cells */
			expect(ls[1].length).toEqual(8);
		});

		it("should not place closing punctuation at the start of a line", function() {
			var closers = "，。？！：；）」』》";
			var str = "地精弓箭手射中了你的左臂" + closers.charAt(0) + "你失去了七点生命" + closers.charAt(1);
			var ls = lines(str, 12);
			ls.forEach(function(line) {
				expect(closers.indexOf(line.charAt(0))).toEqual(-1);
			});
		});

		it("should not place opening punctuation at the end of a line", function() {
			var str = "提示「这里面的内容非常非常长一定会被换行好几次」结束。";
			var ls = lines(str, 12);
			ls.slice(0, -1).forEach(function(line) {
				expect("（《「『【".indexOf(line.charAt(line.length-1))).toEqual(-1);
			});
		});

		it("should keep color formatting aligned across wrapped lines", function() {
			var str = "普通文字%c{red}这一段红色的话太长了必须被拆到两行里面去才可以%c{}恢复默认色";
			var tokens = ROT.Text.tokenize(str, 12, true);
			var fgCount = 0;
			tokens.forEach(function(token) {
				if (token.type === ROT.Text.TYPE_FG && token.value === "red") { fgCount++; }
			});
			/* exactly one red command and one reset, both preserved */
			expect(fgCount).toEqual(1);
			var resets = tokens.filter(function(t) { return t.type === ROT.Text.TYPE_FG && t.value === ""; });
			expect(resets.length).toEqual(1);
		});

		it("should honor forced newlines in term mode", function() {
			var ls = lines("第一行内容。\n第二行内容。", 20);
			expect(ls.length).toEqual(2);
			expect(ls[0]).toEqual("第一行内容。");
		});

		it("should wrap pure English exactly like the legacy tokenizer", function() {
			var str = "The goblin archer fires a crooked arrow. You lose seven hit points.";
			[10, 20, 30].forEach(function(maxWidth) {
				var legacy = ROT.Text.tokenize(str, maxWidth, false)
					.filter(function(t) { return t.type !== ROT.Text.TYPE_BG; })
					.map(function(t) { return t.type === ROT.Text.TYPE_NEWLINE ? "\n" : t.value; })
					.join("")
					.split("\n");
				expect(lines(str, maxWidth)).toEqual(legacy);
			});
		});
	});
});
