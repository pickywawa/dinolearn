import { describe, expect, it } from 'vitest';
import { iconCues } from '../src/ui/cues';
import { LINES } from '../src/core/lines';

const word = (text: string, i: number) => [...text.matchAll(/[\p{L}\p{N}'’-]+/gu)][i]?.[0];

describe('images du didacticiel calées sur la voix', () => {
  it('chaque image arrive avec le mot qui la nomme (français)', () => {
    const games = LINES['hello.4'][0];
    expect(iconCues(games, 5).map((i) => word(games, i))).toEqual(['les', 'les', 'les', 'les', 'même']);
    const gifts = LINES['hello.7'][0];
    expect(iconCues(gifts, 3).map((i) => word(gifts, i))).toEqual(['des', 'des', 'des']);
  });

  it('autre tournure : images réparties sur l\'énumération, dans l\'ordre', () => {
    const cues = iconCues('سنلعب معًا ألعابًا كثيرة: الحيوانات والأشكال والحروف والأرقام، وحتى لغة أخرى!', 5);
    expect(cues).toHaveLength(5);
    expect([...cues].sort((a, b) => a - b)).toEqual(cues);
  });
});
