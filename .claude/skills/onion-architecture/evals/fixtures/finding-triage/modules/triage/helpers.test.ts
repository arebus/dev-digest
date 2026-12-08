import { describe, expect, it } from 'vitest';
import { canTransition } from './helpers.js';

describe('canTransition', () => {
  it('allows open -> accepted', () => expect(canTransition('open', 'accepted')).toBe(true));
  it('blocks fixed -> open', () => expect(canTransition('fixed', 'open')).toBe(false));
  it('allows rejected -> open', () => expect(canTransition('rejected', 'open')).toBe(true));
});
