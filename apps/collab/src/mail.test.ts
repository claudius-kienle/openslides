import { describe, expect, it } from 'vitest';
import { shareMail, spoolName } from './mail.ts';

describe('the message somebody gets when a deck is shared with them', () => {
  const base = {
    deckTitle: 'Q3 review',
    sharedBy: 'Ada',
    sharedByEmail: 'ada@example.com',
    url: 'https://slides.example/#/edit?id=deck-1',
  };

  it('names the deck, the person, and what they may do with it', () => {
    const mail = shareMail({ ...base, role: 'editor', hasAccount: true });

    expect(mail.subject).toBe('Ada shared "Q3 review" with you');
    expect(mail.text).toContain('ada@example.com');
    expect(mail.text).toContain('you can edit it');
    expect(mail.text).toContain(base.url);
  });

  it('says "view" to a viewer, because the two are not interchangeable', () => {
    const mail = shareMail({ ...base, role: 'viewer', hasAccount: true });
    expect(mail.text).toContain('you can view it');
    expect(mail.text).not.toContain('you can edit it');
  });

  /**
   * The case that made magic links the right choice: somebody who has never
   * been here still gets a usable message, and is told in one sentence what
   * following the link will ask of them.
   */
  it('tells a stranger what will happen when they follow the link', () => {
    const mail = shareMail({ ...base, role: 'viewer', hasAccount: false });

    expect(mail.text).toContain('do not have an account');
    expect(mail.text).toContain(base.url);
    // And no sign-in token: an invitation can be read days later, and a link
    // that signs in whoever opens it is a heavier thing to mail than one that
    // asks who they are.
    expect(mail.text).not.toContain('token=');
  });

  it('turns an address into a filename the spool can hold', () => {
    expect(spoolName('Ada.Lovelace+decks@Example.COM')).toBe('ada_lovelace_decks_example_com');
  });
});
