import { describe, expect, it } from 'vitest';
import { reviewUrl } from '../src/domain/review';

describe('avis sur les stores', () => {
  it('une page d\'avis sur iOS et Android, aucune sur le site', () => {
    expect(reviewUrl('ios')).toContain('action=write-review');
    expect(reviewUrl('android')).toContain('id=fr.dinolearn.app');
    expect(reviewUrl('web')).toBeUndefined();
  });
});
