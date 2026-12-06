/**
 * @namespace
 * Contains text tokenization and breaking routines
 */
const RE_COLORS = /%([bc]){([^}]*)}/g;
// token types
export const TYPE_TEXT = 0;
export const TYPE_NEWLINE = 1;
export const TYPE_FG = 2;
export const TYPE_BG = 3;
/**
 * Terminal (cell-grid) width of a single character, in occupied cells.
 * Wide CJK ideographs and full-width punctuation occupy two cells,
 * everything else (ASCII letters, digits, half-width punctuation) occupies one.
 * Mirrors what the `term` display backend actually draws.
 */
export function charWidth(ch) {
    return isWideChar(ch) ? 2 : 1;
}
function isWideChar(ch) {
    let cp = ch.codePointAt(0);
    return ((cp >= 0x1100 && cp <= 0x115F) || /* Hangul Jamo */
        (cp >= 0x2E80 && cp <= 0x303E) || /* CJK radicals, Kangxi, ideographic symbols */
        (cp >= 0x3041 && cp <= 0x33FF) || /* hiragana, katakana, CJK symbols/punct, enclosed CJK */
        (cp >= 0x3400 && cp <= 0x4DBF) || /* CJK extension A */
        (cp >= 0x4E00 && cp <= 0x9FFF) || /* CJK unified ideographs */
        (cp >= 0xA000 && cp <= 0xA4CF) || /* Yi syllables/radicals */
        (cp >= 0xAC00 && cp <= 0xD7A3) || /* Hangul syllables */
        (cp >= 0xA960 && cp <= 0xA97F) || /* Hangul Jamo extended-A */
        (cp >= 0xF900 && cp <= 0xFAFF) || /* CJK compatibility ideographs */
        (cp >= 0xFE30 && cp <= 0xFE4F) || /* CJK compatibility forms */
        (cp >= 0xFF01 && cp <= 0xFF60) || /* full-width ASCII punctuation and letters */
        (cp >= 0xFFE0 && cp <= 0xFFE6) || /* full-width currency signs */
        (cp >= 0x1F300 && cp <= 0x1FAFF) || /* emoji and symbols */
        (cp >= 0x20000 && cp <= 0x3FFFD) /* CJK extensions B-F, compatibility supplement */);
}
/* closing punctuation: must not be placed at the beginning of a line.
   Only full-width marks (and the user-requested curly right quotes) are
   listed; half-width and ambiguous-width Latin punctuation stay out so that
   pure-English wrapping is never affected. */
const NO_LINE_START_CHARS = "，。？！：；、．々》」』）】〉〕｝〟”’";
/* opening punctuation: must not be placed at the end of a line */
const NO_LINE_END_CHARS = "（《「『【〈〔｛〚｟“‘";
const NO_LINE_START = new Set(Array.from(NO_LINE_START_CHARS));
const NO_LINE_END = new Set(Array.from(NO_LINE_END_CHARS));
function noLineStart(ch) {
    return NO_LINE_START.has(ch);
}
function noLineEnd(ch) {
    return NO_LINE_END.has(ch);
}
function isSpaceChar(ch) {
    let code = ch.charCodeAt(0);
    return code === 0x20 || code === 0x3000;
}
/* code units consumed by the character starting at index i */
function charLen(text, i) {
    let code = text.charCodeAt(i);
    return code >= 0xD800 && code <= 0xDBFF ? 2 : 1;
}
/**
 * Measure size of a resulting text block.
 * In the terminal layout (`term === true`) widths are counted in occupied
 * terminal cells, matching what Display.drawText draws: wide/full-width
 * characters count as two cells.
 */
export function measure(str, maxWidth, term = false) {
    if (term) {
        return measureTerm(str, maxWidth);
    }
    let result = { width: 0, height: 1 };
    let tokens = tokenize(str, maxWidth);
    let lineWidth = 0;
    for (let i = 0; i < tokens.length; i++) {
        let token = tokens[i];
        switch (token.type) {
            case TYPE_TEXT:
                lineWidth += token.value.length;
                break;
            case TYPE_NEWLINE:
                result.height++;
                result.width = Math.max(result.width, lineWidth);
                lineWidth = 0;
                break;
        }
    }
    result.width = Math.max(result.width, lineWidth);
    return result;
}
/**
 * Convert string to a series of a formatting commands.
 * Pass `term === true` for the terminal layout: line breaking then works in
 * terminal cells (wide characters count as two), supports breaking between
 * adjacent CJK characters and applies CJK punctuation (kinsoku) rules.
 */
export function tokenize(str, maxWidth, term = false) {
    let result = [];
    /* first tokenization pass - split texts and color formatting commands */
    let offset = 0;
    str.replace(RE_COLORS, function (match, type, name, index) {
        /* string before */
        let part = str.substring(offset, index);
        if (part.length) {
            result.push({
                type: TYPE_TEXT,
                value: part
            });
        }
        /* color command */
        result.push({
            type: (type == "c" ? TYPE_FG : TYPE_BG),
            value: name.trim()
        });
        offset = index + match.length;
        return "";
    });
    /* last remaining part */
    let part = str.substring(offset);
    if (part.length) {
        result.push({
            type: TYPE_TEXT,
            value: part
        });
    }
    return term ? breakLinesTerm(result, maxWidth) : breakLines(result, maxWidth);
}
/* insert line breaks into first-pass tokenized data */
function breakLines(tokens, maxWidth) {
    if (!maxWidth) {
        maxWidth = Infinity;
    }
    let i = 0;
    let lineLength = 0;
    let lastTokenWithSpace = -1;
    while (i < tokens.length) { /* take all text tokens, remove space, apply linebreaks */
        let token = tokens[i];
        if (token.type == TYPE_NEWLINE) { /* reset */
            lineLength = 0;
            lastTokenWithSpace = -1;
        }
        if (token.type != TYPE_TEXT) { /* skip non-text tokens */
            i++;
            continue;
        }
        /* remove spaces at the beginning of line */
        while (lineLength == 0 && token.value.charAt(0) == " ") {
            token.value = token.value.substring(1);
        }
        /* forced newline? insert two new tokens after this one */
        let index = token.value.indexOf("\n");
        if (index != -1) {
            token.value = breakInsideToken(tokens, i, index, true);
            /* if there are spaces at the end, we must remove them (we do not want the line too long) */
            let arr = token.value.split("");
            while (arr.length && arr[arr.length - 1] == " ") {
                arr.pop();
            }
            token.value = arr.join("");
        }
        /* token degenerated? */
        if (!token.value.length) {
            tokens.splice(i, 1);
            continue;
        }
        if (lineLength + token.value.length > maxWidth) { /* line too long, find a suitable breaking spot */
            /* is it possible to break within this token? */
            let index = -1;
            while (1) {
                let nextIndex = token.value.indexOf(" ", index + 1);
                if (nextIndex == -1) {
                    break;
                }
                if (lineLength + nextIndex > maxWidth) {
                    break;
                }
                index = nextIndex;
            }
            if (index != -1) { /* break at space within this one */
                token.value = breakInsideToken(tokens, i, index, true);
            }
            else if (lastTokenWithSpace != -1) { /* is there a previous token where a break can occur? */
                let token = tokens[lastTokenWithSpace];
                let breakIndex = token.value.lastIndexOf(" ");
                token.value = breakInsideToken(tokens, lastTokenWithSpace, breakIndex, true);
                i = lastTokenWithSpace;
            }
            else { /* force break in this token */
                token.value = breakInsideToken(tokens, i, maxWidth - lineLength, false);
            }
        }
        else { /* line not long, continue */
            lineLength += token.value.length;
            if (token.value.indexOf(" ") != -1) {
                lastTokenWithSpace = i;
            }
        }
        i++; /* advance to next token */
    }
    tokens.push({ type: TYPE_NEWLINE }); /* insert fake newline to fix the last text line */
    /* remove trailing space from text tokens before newlines */
    let lastTextToken = null;
    for (let i = 0; i < tokens.length; i++) {
        let token = tokens[i];
        switch (token.type) {
            case TYPE_TEXT:
                lastTextToken = token;
                break;
            case TYPE_NEWLINE:
                if (lastTextToken) { /* remove trailing space */
                    let arr = lastTextToken.value.split("");
                    while (arr.length && arr[arr.length - 1] == " ") {
                        arr.pop();
                    }
                    lastTextToken.value = arr.join("");
                }
                lastTextToken = null;
                break;
        }
    }
    tokens.pop(); /* remove fake token */
    return tokens;
}
/**
 * Create new tokens and insert them into the stream
 * @param {object[]} tokens
 * @param {int} tokenIndex Token being processed
 * @param {int} breakIndex Index within current token's value
 * @param {bool} removeBreakChar Do we want to remove the breaking character?
 * @returns {string} remaining unbroken token value
 */
function breakInsideToken(tokens, tokenIndex, breakIndex, removeBreakChar) {
    let newBreakToken = {
        type: TYPE_NEWLINE
    };
    let newTextToken = {
        type: TYPE_TEXT,
        value: tokens[tokenIndex].value.substring(breakIndex + (removeBreakChar ? 1 : 0))
    };
    tokens.splice(tokenIndex + 1, 0, newBreakToken, newTextToken);
    return tokens[tokenIndex].value.substring(0, breakIndex);
}
function termMeasureTokens(tokens) {
    let width = 0;
    let height = 1;
    let lineWidth = 0;
    for (let token of tokens) {
        switch (token.type) {
            case TYPE_TEXT:
                for (let ch of token.value) {
                    lineWidth += charWidth(ch);
                }
                break;
            case TYPE_NEWLINE:
                height++;
                width = Math.max(width, lineWidth);
                lineWidth = 0;
                break;
        }
    }
    width = Math.max(width, lineWidth);
    return { width, height };
}
function measureTerm(str, maxWidth) {
    if (!maxWidth) {
        maxWidth = Infinity;
    }
    let tokens = [];
    let offset = 0;
    str.replace(RE_COLORS, function (match, type, name, index) {
        let part = str.substring(offset, index);
        if (part.length) {
            tokens.push({ type: TYPE_TEXT, value: part });
        }
        tokens.push({ type: (type == "c" ? TYPE_FG : TYPE_BG), value: name.trim() });
        offset = index + match.length;
        return "";
    });
    let part = str.substring(offset);
    if (part.length) {
        tokens.push({ type: TYPE_TEXT, value: part });
    }
    return termMeasureTokens(breakLinesTerm(tokens, maxWidth));
}
/* total cell width of a character slice */
function termWidth(line) {
    let sum = 0;
    for (let entry of line) {
        sum += entry.width;
    }
    return sum;
}
/*
 * Break opportunities within a line. A split index `k` cuts between
 * characters k-1 and k. Two kinds exist:
 *
 *  - "space": character k-1 is a trailing space; breaking here consumes the
 *    space (keeps English words intact, matching the legacy tokenizer);
 *  - "cjk": characters k-1 and k are both wide and non-space — a boundary
 *    between two adjacent CJK characters.
 */
function breakKind(line, index) {
    if (index <= 0 || index >= line.length) {
        return "";
    }
    if (isSpaceChar(line[index - 1].ch)) {
        return "space";
    }
    let prev = line[index - 1];
    let cur = line[index];
    if (prev.width === 2 && cur.width === 2 &&
        !isSpaceChar(prev.ch) && !isSpaceChar(cur.ch)) {
        return "cjk";
    }
    return "";
}
/*
 * Choose where to split `line` so that `next` (the character that caused the
 * overflow) starts a new line. Kinsoku rules for every candidate:
 *  - the head line must not end with an opening mark （「『（…);
 *  - the new line must not start with a closing mark （。，）！…):
 *    that is line[k] for an in-line break, or `next` for the virtual break
 *    at the end of trailing pending spaces.
 *
 * Space breaks reproduce the legacy pure-English wrapping (last fitting
 * space wins); otherwise the latest CJK boundary is used. Returns 0 when no
 * valid split exists (the caller hard-splits and accepts a shorter line).
 */
function chooseTermBreak(line, next, maxWidth) {
    let total = termWidth(line);
    let endsWithSpace = line.length > 0 && isSpaceChar(line[line.length - 1].ch);
    let lastIndex = endsWithSpace ? line.length : line.length - 1;
    let lastSpace = 0;
    let bestCJK = 0;
    for (let index = 1; index <= lastIndex; index++) {
        let kind;
        let headWidth;
        let tailFirst;
        if (index === line.length) {
            /* virtual break at the pending trailing space(s) */
            kind = "space";
            headWidth = total;
            tailFirst = next;
        }
        else {
            kind = breakKind(line, index);
            if (!kind) {
                continue;
            }
            headWidth = termWidth(line.slice(0, index));
            tailFirst = line[index].ch;
        }
        /* kinsoku: no opening mark at the end of the head */
        if (noLineEnd(line[index - 1].ch)) {
            continue;
        }
        /* kinsoku: no closing mark at the start of the new line */
        if (noLineStart(tailFirst)) {
            continue;
        }
        if (kind === "space") {
            /* the trailing space is consumed by the break, so the emitted head
               line is narrower by that space's own cell width; legacy rule:
               the last fitting space wins */
            let breakSpaceWidth = line[index - 1].width;
            if (headWidth - breakSpaceWidth <= maxWidth) {
                lastSpace = index;
            }
            continue;
        }
        bestCJK = index;
    }
    return lastSpace || bestCJK;
}
/* split a text token into width-annotated characters */
function termChars(text) {
    let result = [];
    for (let i = 0; i < text.length;) {
        let ch = text[i];
        let step = charLen(text, i);
        result.push({ ch, width: charWidth(ch) });
        i += step;
    }
    return result;
}
/**
 * Cell-width aware line breaking for the terminal layout.
 *
 * Rules:
 *  - every line fits into `maxWidth` cells (wide chars count as two);
 *  - English/ASCII words stay intact (break after spaces), unless a single
 *    word is longer than the whole line (then it is hard-split by cells);
 *  - any two adjacent wide (CJK) characters form a break opportunity;
 *  - closing punctuation never starts a line, opening punctuation never ends
 *    one; when a punctuation rule collides with the width limit, the line is
 *    made shorter rather than overflowing.
 */
function breakLinesTerm(tokens, maxWidth) {
    if (!maxWidth) {
        maxWidth = Infinity;
    }
    let result = [];
    let line = []; /* committed content of the current line */
    let lineWidth = 0; /* committed cell width */
    let pending = []; /* trailing spaces, tentatively held */
    function emitLine() {
        if (line.length) {
            result.push({ type: TYPE_TEXT, value: line.map(c => c.ch).join("") });
        }
        result.push({ type: TYPE_NEWLINE });
        line = [];
        lineWidth = 0;
        pending = [];
    }
    for (let token of tokens) {
        if (token.type === TYPE_FG || token.type === TYPE_BG) {
            /* color commands stay inline; they occupy no cells */
            result.push(token);
            continue;
        }
        if (token.type === TYPE_NEWLINE) {
            emitLine();
            continue;
        }
        /* TYPE_TEXT; a queue lets hard splits push characters back */
        let queue = termChars(token.value);
        while (queue.length) {
            let entry = queue.shift();
            let ch = entry.ch;
            /* forced newline inside the text */
            if (ch === "\n") {
                emitLine();
                continue;
            }
            /* spaces on an empty line are leading spaces: drop them */
            if (lineWidth === 0 && isSpaceChar(ch)) {
                continue;
            }
            if (isSpaceChar(ch)) {
                /* tentatively hold the space: it is a break marker */
                pending.push(entry);
                continue;
            }
            if (lineWidth + pending.reduce((s, c) => s + c.width, 0) + entry.width <= maxWidth) {
                /* pending spaces become real content between words */
                for (let p of pending) {
                    line.push(p);
                    lineWidth += p.width;
                }
                pending = [];
                line.push(entry);
                lineWidth += entry.width;
                continue;
            }
            /* overflow: look for a kinsoku-respecting break opportunity */
            let full = line.concat(pending);
            let split = chooseTermBreak(full, ch, maxWidth);
            if (split > 0) {
                let kind = (split === full.length) ? "space" : breakKind(full, split);
                let head = full.slice(0, split);
                let tail = full.slice(split);
                if (kind === "space") {
                    head.pop();
                } /* consume break space */
                while (tail.length && isSpaceChar(tail[0].ch)) {
                    tail.shift();
                }
                result.push({ type: TYPE_TEXT, value: head.map(c => c.ch).join("") });
                result.push({ type: TYPE_NEWLINE });
                line = tail;
                lineWidth = termWidth(line);
                pending = [];
                queue.unshift(entry); /* retry the overflowing character */
                continue;
            }
            /* no usable break opportunity */
            if (line.length === 0) {
                /* a single character wider than (or equal to) the whole line:
                   emit it alone; the only un-fit-able situation, never loops */
                line.push(entry);
                lineWidth += entry.width;
                pending = [];
                continue;
            }
            /* a closing mark cannot start a line and no fitting break exists:
               end the current line short and give the mark its own new line —
               a shorter line is always preferred over an overflow */
            if (noLineStart(ch)) {
                emitLine();
                queue.unshift(entry);
                continue;
            }
            /* hard split: opening marks must not stay at the line end, so
               move any trailing openers onto the new line (line stays short) */
            while (line.length && noLineEnd(line[line.length - 1].ch)) {
                let moved = line.pop();
                lineWidth -= moved.width;
                queue.unshift(moved);
            }
            emitLine();
            queue.unshift(entry); /* retry the overflowing character */
        }
    }
    /* flush the final line without a trailing newline token */
    if (line.length) {
        result.push({ type: TYPE_TEXT, value: line.map(c => c.ch).join("") });
    }
    /* drop empty text tokens that can result from color-only line edges */
    return result.filter(tok => tok.type !== TYPE_TEXT || tok.value.length > 0);
}
