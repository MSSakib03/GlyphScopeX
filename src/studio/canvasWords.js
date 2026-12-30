// What a screen reader is told of the work on the canvas: the step just made, undone or done again,
// how many points are chosen, the tool in hand, the letter that is opened. Only what changed is said.

/** 'n: 2 shapes, 12 points', or that it is empty. */
export const letterWords = (now, t = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k])) => (!now.letter ? '' : !now.shapes
  ? t('{n}: empty', { n: now.letter })
  : t(now.shapes === 1 ? '{n}: 1 shape, {p} points' : '{n}: {s} shapes, {p} points', { n: now.letter, s: now.shapes, p: now.points }));

/**
 * @param was, now  { letter, shapes, points, tool, chosen, past, future, last, next, of }: `past` and `future` how many steps
 *                  there are, `last` the newest step's name, `next` the one just undone, `at` and `nextAt` when those two were made, `of` anything that changes with every step
 * @returns {string} '' when there is nothing to say
 */
export const canvasWords = (was, now, t = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k])) => {
  if (!was || !now) return '';
  const says = []; const back = now.past < was.past && now.future > was.future; const again = now.past > was.past && now.future === was.future - 1 && now.last === was.next && now.at === was.nextAt; // (a new step, one of the same name too, has a time of its own; it empties what could be done again: that is no doing again)
  if (now.letter !== was.letter) says.push(letterWords(now, t));
  if (back && now.next) says.push(t('Undone: {s}', { s: t(now.next) }));
  else if (again && now.last) says.push(t('Done again: {s}', { s: t(now.last) }));
  else if (now.of !== was.of && now.last) says.push(t(now.last));
  if (now.tool !== was.tool && now.tool) says.push(t(now.tool));
  if (now.chosen !== was.chosen && now.letter === was.letter) says.push(now.chosen === 0 ? t('No point chosen') : t(now.chosen === 1 ? '1 point chosen' : '{n} points chosen', { n: now.chosen }));
  return says.join('. ');
};
