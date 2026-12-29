// The Studio's drawing tools: names, icons and keys (FontLab's where it has the tool), and what
// each does with the mouse and keys (`how`, for the help panel).

import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { focusStage } from './useDismiss';
import { liveTool } from './keySet';
import {
  MousePointer2, Spline, PenTool, Pencil, Scissors, Ruler, Square, Circle, Hand, ZoomIn, Eraser, Grid2x2, Waypoints, Brush, Hexagon,
  RotateCw, Scaling, Anchor, ImagePlus, MoveHorizontal, Columns2, UnfoldHorizontal, Tangent, DraftingCompass, Slash, Blocks, Pointer,
} from 'lucide-react';

/** Whether a dialog, the palette or another window stands over the drawing window: its keys are not for the canvas. */
export const dialogOpen = () => typeof document !== 'undefined' && !!document.querySelector('[role="dialog"][aria-modal="true"]');

// the control the mouse pressed last, until the focus goes elsewhere (:focus-visible does not tell: it turns true with the first key, before that key is handed out)
let clicked = null;
/**
 * A press on a drawing takes hold of something at once, and the field where one was typing is left only after it: a number typed for the
 * point (or the letter) in hand would go to the one just taken. So the field is left first, and what is typed there counts for what it was typed for.
 * @returns {boolean} whether a field was left
 */
export const leaveField = (target, field) => {
  const typed = field?.tagName === 'TEXTAREA' || (field?.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'color', 'button', 'file'].includes(field.type));
  const on = typed && target !== field ? target?.closest?.('[data-stage], svg, canvas') : null; if (!on || on.closest('button, a, label')) return false;
  flushSync(() => field.blur()); return true;
};
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pointerdown', (e) => { leaveField(e.target, document.activeElement); clicked = e.target?.closest?.('button,a,input,select,textarea,summary,[tabindex]') || null; }, true);
  window.addEventListener('focusin', (e) => { if (e.target !== clicked) clicked = null; }, true);
}
/** Whether a control has the focus only because it was clicked. */
export const onlyClicked = (el) => !!el && el === clicked;
/** Whether the keys are for the drawing though a control has the focus: it was only clicked, and stands in no panel or menu of its own. */
export const keysForCanvas = (el) => onlyClicked(el) && !el.closest('[role="dialog"],[role="menu"]') && !!document.querySelector('svg[role="application"]');

/** Arrow keys, Home and End in a role="radiogroup": they move to the next choice and take it. `across`: choices in a row, for a grid. */
export const radioKeys = (across = 1) => (e) => {
  const all = [...e.currentTarget.querySelectorAll('[role="radio"]:not([disabled])')]; const at = all.indexOf(document.activeElement);
  if (at < 0 || keysForCanvas(all[at])) return;
  const by = { ArrowRight: 1, ArrowDown: across, ArrowLeft: -1, ArrowUp: -across }[e.key];
  const to = by ? (at + by + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
  if (to < 0) return;
  e.preventDefault(); all[to].focus(); all[to].click();
};

/** A panel or menu that opens takes the keyboard (its `[data-first]`, or itself), and gives it back when it closes. */
export const useTakesFocus = () => {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; const was = document.activeElement;
    (el?.querySelector('[data-first]') || el)?.focus({ preventScroll: true });
    return () => { const now = document.activeElement; if (now && now !== document.body && !el?.contains(now)) return; if (was?.isConnected && was !== document.body) was.focus({ preventScroll: true }); else focusStage(); };
  }, []);
  return ref;
};

/** Every tool, with the short name the pill shows and FontLab's keys. */
export const TOOLS = [
  { id: 'points', name: 'Contour', label: 'Contour: nodes and handles', icon: Spline, keys: 'A', group: 'pick', about: 'Change the shape point by point.',
    how: [['Click a point', 'select it'], ['Drag', 'move points, handles or a stretch of outline'], ['Shift-click', 'add to the selection'], ['Alt-click a line', 'bend it into a curve'], ['Ctrl-drag a curve', 'rounder or squarer: both its handles longer or shorter'], ['Ctrl while dragging', 'no snapping'], ['Double-click a point', 'corner ↔ smooth'], ['Alt-drag on empty space', 'lasso'], ['Arrows', 'nudge by 1, Shift 10, Ctrl 100']] },
  { id: 'select', name: 'Element', label: 'Element: whole shapes, resize and turn', icon: MousePointer2, keys: 'V', group: 'pick', about: 'Move, resize and turn whole shapes.',
    how: [['Click a shape', 'select it'], ['Drag a handle', 'resize; Shift keeps proportions, Alt from the centre'], ['Drag outside a corner', 'turn; Shift for 15° steps'], ['Click another letter', 'go to it']] },
  { id: 'stem', name: 'Stem', label: 'Stem: make strokes thicker, thinner or move them', icon: UnfoldHorizontal, keys: 'G', group: 'pick', about: 'Finds the strokes in the outline. Fix a stroke that is too thin, or make a letter bolder, without touching points.',
    how: [['Point at a stroke', 'see its thickness'], ['Drag its middle', 'move the stroke'], ['Drag an edge', 'make it thicker or thinner; Alt for both edges'], ['When the thickness changes, in the Tool tab', 'both sides move, or one of them stays'], ['Make them as thick as this one', 'the other stems of the letter follow'], ['↑ ↓', 'thicker or thinner by 1'], ['Shift+↑ ↓', 'the next stem width used in the font'], ['← →', 'move it by 1, Shift 10']] },
  { id: 'pen', name: 'Pen', label: 'Pen', icon: PenTool, keys: 'P', group: 'pen', about: 'Draw outlines exactly, point by point.',
    how: [['Easy curve, Handles or Straight lines, at the top', 'how the pen draws'], ['Easy curve: click along the shape', 'smooth points; the curve finds its own way'], ['Alt-click', 'a corner (in Straight lines: a smooth point)'], ['Drag a point', 'move it, also the one just set'], ['Click the curve being drawn', 'one more point on it'], ['Double-click a point', 'corner or smooth'], ['Click the first point, or Enter', 'close the shape'], ['Esc, or Done beside the shape', 'leave the shape as it is'], ['Backspace', 'take the last point back'], ['Shift', 'level, upright or 45°'], ['Handles: click, or drag', 'a corner, or a curve with its handles'], ['Handles: Alt while dragging', 'bend only the side ahead'], ['Handles: Space while dragging', 'move the point itself'], ['Click an outline', 'add a point to it'], ['Alt-click a point', 'take it away and keep the curve'], ['Hold Ctrl', 'change points for a moment'], ['With a finger', 'the same by taps and drags; Back, Close and Done stand beside the shape'], ['After Esc', '“Go on with the last shape” takes it up again']] },
  { id: 'rapid', name: 'Rapid', label: 'Rapid: click corners, Alt-click smooth points', icon: Waypoints, keys: 'Shift+P', group: 'pen', about: 'Click round a shape; the curves are worked out for you.',
    how: [['Click', 'corner'], ['Alt-click', 'smooth point'], ['Click the first point, Enter or double-click', 'finish'], ['Corner radius, at the top', 'the corners between straight sides are rounded when the shape closes'], ['Backspace', 'take the last point back']] },
  { id: 'brush', name: 'Brush', label: 'Brush: paint a stroke that becomes outline', icon: Brush, keys: 'B', group: 'paint', about: 'The quickest way to a letter: write it, and each stroke becomes an outline.',
    how: [['Snap ends, in the tool’s options', 'a stroke let go near another one is carried onto it; one that begins on another’s end goes on with it'], ['Paint to add', 'a stroke becomes one shape with the ink it touches'], ['Thin the joins, in the brush’s settings', 'strokes get thinner where they meet'], ['Drag', 'paint a stroke over the pale letter'], ['Shift + drag', 'a straight stroke; level ones meet the headline'], ['Click', 'a dot; with a finger, hold a moment'], ['Hold still at the end', 'the line becomes a tidy shape; move to size and turn it'], ['Tidy, in the tool’s options (Q)', 'lines, arcs and circles come out true by themselves; Undo gives your own line back'], ['Rulers and mirror, in the tool’s options', 'mirror, steps of 15°, rulers, the usual stem, the last stroke again'], ['[ and ]', 'thinner or thicker'], ['Steady, at the top', 'takes out the shake'], ['Join strokes', 'one outline out of all of them']] },
  { id: 'stroke', name: 'Stroke', label: 'Stroke: bend painted strokes, change their width or brush', icon: Tangent, keys: 'L', group: 'paint', about: 'Every brush stroke remembers the hand’s line. Bend it, make it thicker or give it another brush, in this letter or in the whole font.',
    how: [['Ends, in the tool’s options', 'a wedge at the start, a taper at the end, or both'], ['Thicken or Thin, then rub along a stroke', 'thicker or thinner just there; Alt turns it round'], ['Click a stroke', 'pick it'], ['Drag a round point', 'bend the stroke there'], ['Drag the stroke', 'move it'], ['Double-click the line', 'add a point to bend by'], ['Delete', 'remove the stroke'], ['Width and brush, at the top', 'change it; Same for others, in the tool’s options, spreads it']] },
  { id: 'pencil', name: 'Pencil', label: 'Pencil: draw a shape freehand', icon: Pencil, keys: 'N', group: 'paint', about: 'Draw the edge of a shape by hand; it is smoothed into curves.',
    how: [['Drag round the shape', 'it closes by itself; a green ring says when the ends meet'], ['Smooth ↔ True to hand, at the top', 'how the line is fitted; moved after a stroke, the last line is fitted again'], ['Shape or Line, at the top', 'a filled shape, or a line with the brush’s width'], ['Begin and end on an outline', 'that piece of it is drawn anew'], ['Hold Shift', 'a straight stretch'], ['Rest a moment while drawing', 'a corner there'], ['Draw in the middle of a shape', 'cut a hole in it'], ['Hold still at the end', 'a true circle, box or triangle']] },
  { id: 'eraser', name: 'Eraser', label: 'Eraser: rub out part of the outline', icon: Eraser, keys: 'Shift+E', group: 'paint', about: 'Rub out ink.', how: [['Drag', 'erase'], ['Shift', 'a straight rub, in 15° steps'], ['The choices at the top', 'what the eraser takes away: an area, whole shapes, up to a crossing, single points, a gap across a stroke; or bring back what was rubbed out'], ['How it is led, in the Tool tab', 'by hand, straight, as a box or as a loop'], ['Tip, in the Tool tab', 'round, square, flat at an angle, or the nib of your brush'], ['Width, at the top', 'size of the eraser'], ['The other end of a stylus', 'rubs out with any tool in hand']] },
  { id: 'rect', name: 'Rectangle', label: 'Rectangle', icon: Square, keys: 'U', group: 'shape', about: 'Stems and bars. Near a width the font already uses, the rectangle snaps to it.',
    how: [['Click a shape drawn here', 'take it in hand again: its size, corners and turn, by its handles or the numbers at the top'], ['Add, Cut, Keep what is common, at the top', 'the shape in hand with the rest of the drawing'], ['Make it plain points', 'an ordinary outline from then on'], ['Drag', 'draw it'], ['Shift', 'square'], ['Alt', 'from the centre'], ['Corner radius, at the top', 'round corners; more than half the shape gives a pill'], ['Squarer', 'round corners that come nearer to a square']] },
  { id: 'ellipse', name: 'Ellipse', label: 'Ellipse', icon: Circle, keys: 'O', group: 'shape', about: 'Dots and bowls.', how: [['Click a shape drawn here', 'take it in hand again: its size, corners and turn, by its handles or the numbers at the top'], ['Add, Cut, Keep what is common, at the top', 'the shape in hand with the rest of the drawing'], ['Make it plain points', 'an ordinary outline from then on'], ['Drag', 'draw it'], ['In the middle of a shape', 'cut a hole in it'], ['Shift', 'circle'], ['Alt', 'from the centre'], ['Squarer', 'round sides that come nearer to a square, for square bowls']] },
  { id: 'polygon', name: 'Polygon', label: 'Polygon and star', icon: Hexagon, keys: 'Y', group: 'shape', about: 'Triangles, stars, half rounds, drops, arrows and crosses.', how: [['Click a shape drawn here', 'take it in hand again: its size, corners and turn, by its handles or the numbers at the top'], ['Add, Cut, Keep what is common, at the top', 'the shape in hand with the rest of the drawing'], ['Make it plain points', 'an ordinary outline from then on'], ['The choices at the top', 'which shape is drawn'], ['Drag', 'draw it: a polygon and a star from the centre, the others from corner to corner'], ['Shift', 'upright; the others as wide as high'], ['Sides, Star and Thick, at the top', 'its form']] },
  { id: 'arc', name: 'Line and arc', label: 'Line and arc: from one end to the other', icon: Slash, keys: 'Shift+L', group: 'shape', about: 'A straight line or a piece of a circle, with a width and ends of its own. It stays a stroke: bend it or give it another width at any time.',
    how: [['Drag', 'from one end to the other'], ['Line or Arc, at the top', 'what a drag draws'], ['Drag a round handle', 'move that end; an arc keeps its form'], ['Drag the square handle', 'bend it; it catches a quarter and a half circle'], ['Shift', '15° steps'], ['Click a line drawn here', 'take it in hand again'], ['Width and ends, in the tool’s options', 'change the line in hand, and the next ones'], ['Delete', 'remove the line in hand']] },
  { id: 'bricks', name: 'Bricks', label: 'Bricks: build a letter from cells', icon: Blocks, keys: 'Shift+B', group: 'shape', about: 'Lay bricks on a grid, as on squared paper. Bricks side by side become one shape, and the letter can be built on at any time.',
    how: [['Drag', 'lay bricks'], ['Click a brick like the one in hand', 'take it away'], ['Alt, or Take away at the top', 'take bricks away'], ['Turn, at the top', 'a quarter turn'], ['Cell, at the top', 'how large the bricks are; those of this letter go along'], ['Gap, in the tool’s options', 'white between the bricks'], ['Make a brick of this letter', 'a brick of your own, for every letter of this font'], ['Move a point by hand', 'the letter is an ordinary outline from then on']] },
  { id: 'ruler', name: 'Drawing rulers', label: 'Drawing rulers: guides to draw along', icon: DraftingCompass, keys: 'E', group: 'shape', about: 'Lay a straight edge, an arc, a circle, a set square or a curve on the canvas. The Brush, Pencil and Eraser then run along it.',
    how: [['+ Ruler, at the top', 'lay one, or make one from a contour of the letter'], ['Drag a ruler', 'move it'], ['Drag a round handle', 'size, turn or bend it; Shift for 15° steps'], ['Two fingers on a ruler', 'move, turn and size it at once'], ['Arrows, [ and ]', 'move by 1, Shift 10; turn by 1°'], ['Double-click a curve', 'add or take off a point'], ['Parallels', 'two lines at a distance, for even stems'], ['Keep', 'use it in every font'], ['Shift+R', 'draw along the rulers or not']] },
  { id: 'scale', name: 'Scale', label: 'Scale', icon: Scaling, keys: 'S', group: 'change', about: 'Resize the selected points, or the whole letter.', how: [['Drag away from the marked place', 'bigger'], ['Sized from', 'which place stays: the middle, a side or a corner'], ['Quick sizes, Sizes in steps of', 'exact sizes, by a button or while you drag'], ['Keep proportions, the link at the top', 'width and height together'], ['Shift', 'the other way for this drag']] },
  { id: 'rotate', name: 'Rotate', label: 'Rotate', icon: RotateCw, keys: 'R', group: 'change', about: 'Turn the selected points, or the whole letter.', how: [['Drag round the marked place', 'turn'], ['Shift', '15° steps'], ['Steps, at the top', 'every turn goes in 1°, 5°, 15° or 45°'], ['Turned about', 'which place stays: the middle, a side or a corner'], ['Copies all round', 'the chosen shapes again and again about that place: a flower, an asterisk']] },
  { id: 'warp', name: 'Warp', label: 'Warp: bend with a mesh', icon: Grid2x2, keys: 'W', group: 'change', about: 'Bend the letter like rubber.', how: [['Drag a mesh node', 'the outline follows'], ['Select points first', 'bend only those'], ['Ready bends', 'arch, wave, bulge, a wider top or foot, a bow; Strength says how much, below 0 the other way']] },
  { id: 'push', name: 'Push', label: 'Push: shape the outline like clay', icon: Pointer, keys: 'Shift+G', group: 'change', about: 'Push the outline about with the pointer or a finger. What lies under the ring goes along, and nothing else moves.',
    how: [['Drag', 'push the outline'], ['Size, at the top', 'how wide the ring is'], ['Strength, at the top', 'how much the outline goes along'], ['Straight edges bend too, in the tool’s options', 'a straight edge gets a curve where it is pushed']] },
  { id: 'knife', name: 'Knife', label: 'Knife: cut contours', icon: Scissors, keys: 'J', group: 'cut', about: 'Cut a shape in two, or into stripes.', how: [['Drag across the outline', 'cut'], ['Gap, at the top', 'so much ink goes along the cut'], ['Both sides, Above, Below', 'which pieces stay'], ['Several cuts at once', 'side by side, at a set distance'], ['Shift', '45° steps']] },
  { id: 'measure', name: 'Measure', label: 'Measure stems and distances', icon: Ruler, keys: 'D', group: 'cut', about: 'Read any distance.', how: [['Drag', 'length, angle and every crossing'], ['Level or Upright, at the top', 'the line stays so'], ['What the line crosses, in the Tool tab', 'the ink and the white, one by one'], ['Shift', '45° steps'], ['Esc', 'clear']] },
  { id: 'anchor', name: 'Anchor', label: 'Anchor: where marks attach', icon: Anchor, keys: 'Shift+A', group: 'cut', about: 'Say where vowel signs and accents sit.', how: [['Click', 'add an anchor'], ['Over the middle, at the top', 'it stands over the middle of the letter wherever you click'], ['By the letter, Place for marks, The mark’s own', 'what the anchor is for'], ['Drag', 'move it'], ['Alt-click', 'remove it']] },
  { id: 'image', name: 'Picture', label: 'Picture: upload a drawing and trace it', icon: ImagePlus, keys: 'I', group: 'image', about: 'Put a photo or scan behind the letter and turn its ink into an outline.',
    how: [['Click', 'choose a picture; you can also drop or paste one'], ['Drag', 'move it'], ['Drag a corner', 'resize it'], ['Trace, at the top', 'make the outline']] },
  { id: 'hand', name: 'Hand', label: 'Move the view (or hold Space)', icon: Hand, keys: 'H', group: 'view', about: 'Move about without changing anything.', how: [['Drag', 'move the view'], ['Space + drag', 'the same, with any tool']] },
  { id: 'zoom', name: 'Zoom', label: 'Zoom (Alt to zoom out)', icon: ZoomIn, keys: 'Z', group: 'view', about: 'Look closer.', how: [['Click', 'zoom in'], ['Alt-click', 'zoom out'], ['Ctrl + wheel', 'zoom with any tool'], ['Ctrl+0', 'fit in the window']] },
].map(x => liveTool(x)); // (their keys are those of now, also when the user changed them)
/** The two ways to work on the line of text. */
export const LINE_TOOLS = [
  { id: 'space', name: 'Metrics', label: 'Metrics: side bearings and widths', icon: MoveHorizontal, keys: 'M', about: 'The white on each side of a letter. Even white is what makes a font read well.',
    how: [[';', 'let the Studio set both sides from the shape'], ['Drag the left or right of a letter', 'change that side'], ['Drag the middle', 'move the letter in its width'], ['← →', 'move by 1, Shift 10; Ctrl left side, Alt right side'], ['Tab', 'next letter in the line; Esc, then Tab, leaves the drawing'], ['Back', 'by the arrow at the top left; Alt+← is the right side here']] },
  { id: 'kern', name: 'Kern a pair', label: 'Kern a pair, on the letters themselves', icon: Columns2, keys: 'K', about: 'Mend single pairs that still look too open or too tight, after the side bearings are right.',
    how: [[';', 'let the Studio kern the pair'], ['Drag a letter', 'closer to or further from the one before'], ['← →', 'by 1, Shift 10, Ctrl 100'], ['Alt', 'only this pair, not its whole group'], ['Tab', 'next pair; Esc, then Tab, leaves the drawing'], ['Back', 'by the arrow at the top left; Alt+← kerns here']] },
].map(x => liveTool(x, `mode-${x.id}`));
/** Help for the pages that have no tool. */
export const PAGE_HELP = {
  font: { name: 'All glyphs', about: 'Every letter of the font. Pale letters are waiting to be drawn.', how: [['Double-click or Enter', 'open a letter'], ['Click a dashed cell', 'add that character'], ['Shift / Ctrl-click', 'select several, then use the Glyph menu on all'], ['Type a letter', 'jump to it'], [';', 'space the selected letters']] },
  progress: { name: 'Progress', about: 'What to do next. Work in small groups: draw a few letters, space them, read them in words, then go on.', how: [['Draw', 'opens the next letter of the group'], ['Space', 'sets the group in a line to space'], ['Steps', 'the whole way to a finished font']] },
  conjunct: { name: 'Conjuncts', about: 'Build a conjunct from the letters you drew. Both letters stay on screen.', how: [['Type or pick a conjunct', 'it is built at once'], ['Drag a part', 'place it'], ['Drag its corner', 'resize it'], ['Redraw a letter', 'every conjunct made of it follows']] },
  kerning: { name: 'Kerning', about: 'Every kerned pair. Step through them and judge each one large.', how: [['↑ ↓', 'previous or next pair'], ['← →', 'closer or further by 1, Shift 10'], [';', 'work the value out from the shapes'], ['Type AV in the search', 'find or start a pair']] },
  features: { name: 'Features', about: 'Rules that swap letters while typing: conjuncts, joining forms, ligatures, alternates.', how: [['Rules', 'add or change one'], ['Marks', 'where vowel signs and accents sit on each letter'], ['Shaping test', 'which conjuncts and joining forms the font makes']] },
  forms: { name: 'Forms', about: 'What the script needs beyond single letters. Pick the script over the list at the left; the tools change with it.', how: [['Shared shapes', 'draw ٮ and one dot: ب ت ث پ are made, in every joining form'], ['Drag the blue marks', 'to place them, on one letter or on all of its shape'], ['Joining forms', 'begin the first, middle and last forms from the letter, then bend them'], ['Conjunct forms', 'half, below, reph: any two consonants join'], ['Ligatures', 'type the letters as they are written']] },
  design: { name: 'Design', about: 'What gives a font its character beyond single letters.', how: [['Natural writing', 'several forms of a letter, used in turn'], ['Word starts and ends', 'their own forms, chosen by the font'], ['Headline, Sign widths', 'for Bangla, Hindi and Punjabi; Headline is there once a few letters with one are drawn'], ['Joins, Kashida', 'for joined writing'], ['Look over', 'hints a trained eye would give'], ['Poster', 'a picture to share']] },
  styles: { name: 'Styles', about: 'Bold, Italic and other weights, made from the letters you drew.', how: [['Click a style', 'add it to the family and adjust it; click again to leave it out'], ['How bold', 'make that weight thicker or thinner'], ['Finish it by hand', 'open the style as its own project; the family then uses your letters'], ['Download', 'every ticked style in one ZIP']] },
  info: { name: 'Info', about: 'Names, line spacing and licence that go into the font file.', how: [] },
};
/** Keys that work with every drawing tool. */
export const EVERYWHERE = [['Hold a tool’s key', 'use it for a moment; let go to return'], ['Tab', 'next letter in the line; Esc, then Tab, leaves the drawing'], ['C', 'a cross moved by the arrows, to draw without a mouse: Space puts the tool down and lifts it, Enter clicks, Esc ends'], ['Hold 4 and drag', 'turn the canvas like paper; Shift: steps of 15°'], ['Hold Space', 'see the letter solid, drag to move the view'], ['Right-click', 'what you can do here'], [', and .', 'previous and next letter'], ['Ctrl+Z', 'undo, up to 200 steps'], ['Ctrl+K', 'find any command']];

/** What the eraser takes away: [id, name, what it does]. The ids are the modes of `erase` (eraser.js). */
export const ERASER_MODES = [
  ['area', 'Area', 'Rubs out what the eraser passes over, and closes the outline around the gap.'],
  ['stroke', 'Whole shape', 'Takes away every shape the eraser touches, whole.'],
  ['to-crossing', 'Up to the crossing', 'Takes the touched stroke away as far as where it crosses another, or itself, and leaves the rest whole.'],
  ['points', 'Points', 'Takes away the points it touches; the curve closes over them. Fewer points, a calmer outline.'],
  ['gap', 'Gap', 'Tap a stroke: a gap straight across it, as in a stencil. Or drag the way the gap should go.'],
  ['back', 'Bring back', 'Rubs back what you rubbed out: it shows in pale red.'],
];
/** The eraser's mode of a tab: the one chosen last, or rubbing out an area. */
export const eraserMode = (tab) => (ERASER_MODES.some(m => m[0] === tab?.eraserMode) ? tab.eraserMode : 'area');
