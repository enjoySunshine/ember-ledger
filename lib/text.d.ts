/**
 * @namespace
 * Contains text tokenization and breaking routines
 */
export declare const TYPE_TEXT = 0;
export declare const TYPE_NEWLINE = 1;
export declare const TYPE_FG = 2;
export declare const TYPE_BG = 3;
/**
 * Terminal (cell-grid) width of a single character, in occupied cells.
 * Wide CJK ideographs and full-width punctuation occupy two cells,
 * everything else (ASCII letters, digits, half-width punctuation) occupies one.
 * Mirrors what the `term` display backend actually draws.
 */
export declare function charWidth(ch: string): number;
/**
 * Measure size of a resulting text block.
 * In the terminal layout (`term === true`) widths are counted in occupied
 * terminal cells, matching what Display.drawText draws: wide/full-width
 * characters count as two cells.
 */
export declare function measure(str: string, maxWidth: number, term?: boolean): {
    width: number;
    height: number;
};
/**
 * Convert string to a series of a formatting commands.
 * Pass `term === true` for the terminal layout: line breaking then works in
 * terminal cells (wide characters count as two), supports breaking between
 * adjacent CJK characters and applies CJK punctuation (kinsoku) rules.
 */
export declare function tokenize(str: string, maxWidth: number, term?: boolean): any[];
