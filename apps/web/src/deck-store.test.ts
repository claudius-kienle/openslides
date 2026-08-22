import { describe, expect, it } from 'vitest';
import { collabUrl } from './deck-store.ts';

/**
 * The address of the collaboration server, which used to be a constant reading
 * `ws://127.0.0.1:1234`.
 *
 * That constant is why two machines could not collaborate: it is correct on the
 * one running the server and, on every other one, names that machine's own
 * localhost — so the second person edited a private copy of a deck they thought
 * they were sharing, with nothing on screen saying so. The rule below is that
 * the socket lives wherever the page came from.
 */
describe('collabUrl', () => {
  it('follows the origin the page was served from', () => {
    expect(collabUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe(
      'ws://localhost:5173/collab',
    );
  });

  it("is the laptop's address when that is what the browser was pointed at", () => {
    expect(collabUrl({ protocol: 'http:', host: '192.168.178.91:5173' })).toBe(
      'ws://192.168.178.91:5173/collab',
    );
  });

  it('upgrades with the page: a secure page never opens an insecure socket', () => {
    expect(collabUrl({ protocol: 'https:', host: 'slides.example.com' })).toBe(
      'wss://slides.example.com/collab',
    );
  });

  it('yields to an explicitly configured server', () => {
    expect(
      collabUrl({ protocol: 'https:', host: 'slides.example.com' }, 'wss://collab.example.com'),
    ).toBe('wss://collab.example.com');
  });
});
