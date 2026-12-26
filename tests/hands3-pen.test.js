// The pen a new font starts with is the pen its script is written with, and the wizard names that same pen.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { PROFILES, profileOf } from '../src/fontlab/engine/scriptProfiles';
import { BRUSH_SET, brushById } from '../src/fontlab/engine/brushes';
import { BRUSHES } from '../src/fontlab/engine/brushes';
import { NIB_ANGLES, answersPressure, brushForScripts, brushGroups, brushOfPen, hasFlatNib, nibAngle, penScript, scriptFirst, usualPenText } from '../src/studio/brushList';
import BrushPicker from '../src/studio/BrushPicker.jsx';

describe('the pen a font starts with', () => {
  it('is the pen of its script’s profile, for every script that has one', () => {
    PROFILES.forEach((p) => {
      const b = brushForScripts([p.id]); const pen = profileOf(p.id).pen;
      if (pen.brush === 'round') { expect(b, p.id).toBeNull(); return; }
      expect(b, p.id).toBeTruthy(); expect(b.id, p.id).toBe(pen.brush);
      if (pen.angle !== null && hasFlatNib(b)) expect(nibAngle(b), p.id).toBe(pen.angle);
    });
  });
  it('Arabic begins with the qalam at 55°, Latin with a broad nib at 30°, Hebrew with one at 65°, Chinese and Japanese with the pointed brush', () => {
    expect(brushForScripts(['Arab']).name).toBe('Qalam, naskh'); expect(nibAngle(brushForScripts(['Arab']))).toBe(55);
    expect(brushForScripts(['Latn'])).toBe(brushById('broad'));
    expect(brushForScripts(['Hebr']).id).toBe('broad'); expect(nibAngle(brushForScripts(['Hebr']))).toBe(65);
    expect(brushForScripts(['Hani'])).toBe(brushById('brush')); expect(brushForScripts(['Kana', 'Hira', 'Hani', 'Latn']).id).toBe('brush');
    expect(brushForScripts(['Taml'])).toBeNull(); expect(brushForScripts(['Thai'])).toBeNull();
  });
  it('the script that is not Latin decides, and a hand chosen for Arabic brings its own qalam', () => {
    expect(penScript(['Latn', 'Arab'])).toBe('Arab'); expect(brushForScripts(['Latn', 'Arab']).id).toBe('reed');
    expect(brushForScripts(['Arab'], { Arab: 'nastaliq' }).id).toBe('nastaliq'); expect(nibAngle(brushForScripts(['Arab'], { Arab: 'ruqah' }))).toBe(60);
    expect(brushForScripts(['Arab'], { Arab: 'maghribi' })).toBeNull();
  });
  it('the words for a script’s usual pen name the brush the font starts with', () => {
    PROFILES.forEach((p) => { const pen = profileOf(p.id).pen; const b = brushOfPen(pen); expect(usualPenText(pen), p.id).toContain(b ? `“${b.name}”` : '“Round pen”'); });
    expect(usualPenText(profileOf('Latn').pen)).toBe('A flat pen held at 30° (the brush “Broad nib, roman”)');
    expect(usualPenText(profileOf('Arab').pen)).toBe('A flat pen held at about 55° (the brush “Qalam, naskh”)');
    expect(usualPenText(profileOf('Hani').pen)).toMatch(/^A soft brush: thick where it is pressed.*“Pointed brush”/);
    expect(usualPenText(profileOf('Taml').pen)).toMatch(/^A round pen/);
    expect(BRUSHES.find(b => b.id === 'round').name).toBe('Round pen'); // the brush a font without a pen of its own keeps
  });
  it('where the usual tool is a brush, the font starts with one that answers to pressure', () => {
    ['Hani', 'Kana', 'Hira', 'Hang', 'Mong'].forEach(id => expect(answersPressure(brushForScripts([id])), id).toBe(true));
    expect(answersPressure(brushById('broad'))).toBe(false); expect(answersPressure(brushById('fountain'))).toBe(true); expect(answersPressure(BRUSHES.find(b => b.id === 'round'))).toBe(false); expect(answersPressure(BRUSHES.find(b => b.id === 'pointed'))).toBe(true);
  });
});

describe('the brush picker', () => {
  it('says on a brush that it answers to pressure, and on no other', () => {
    const html = renderToString(React.createElement(BrushPicker, { brush: brushById('broad'), onPick: () => {}, onClose: () => {} }));
    const tagged = html.split('data-brush="').slice(1).filter(part => part.includes('data-pressure')).map(part => part.slice(0, part.indexOf('"')));
    const should = [...BRUSH_SET, ...BRUSHES].filter(answersPressure).map(b => `${BRUSH_SET.includes(b) ? 2 : 1}:${b.id}`);
    expect(should.length).toBeGreaterThan(5); expect(tagged.sort()).toEqual(should.sort());
    expect(html).toContain('Answers to pressure');
  });
  it('puts the pens of the font’s own script first, and names no script on an angle', () => {
    const pens = BRUSH_SET.filter(b => b.group === 'Pens of the script');
    expect(scriptFirst(pens, 'Deva')[0].id).toBe('deva-reed'); expect(scriptFirst(pens, 'Beng')[0].id).toBe('bangla-reed'); expect(scriptFirst(pens, 'Arab')[0].id).toBe('reed');
    expect(scriptFirst(pens, 'Latn')).toEqual(pens); expect(scriptFirst(pens, 'Deva')).toHaveLength(pens.length);
    brushForScripts(['Deva']); expect(brushGroups()[0].brushes[0].id).toBe('deva-reed'); // the font opened last
    brushForScripts([]); expect(brushGroups()[0].brushes[0].id).toBe('bangla-reed');
    NIB_ANGLES.forEach(a => expect(a[1]).toMatch(/^\d+°$/));
  });
});
