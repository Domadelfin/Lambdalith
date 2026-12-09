import { BadRequestException } from '@nestjs/common';
import { parseCreateEvent } from './events.controller.js';

describe('parseCreateEvent', () => {
  it('accepts a valid body and trims the title', () => {
    expect(
      parseCreateEvent({ title: '  DevFest  ', startsAt: '2027-03-01T09:00:00Z' }),
    ).toEqual({ title: 'DevFest', startsAt: new Date('2027-03-01T09:00:00Z') });
  });

  it.each([
    [undefined],
    [{}],
    [{ title: '', startsAt: '2027-03-01' }],
    [{ title: 'x', startsAt: 'not a date' }],
    [{ title: 'x', startsAt: 123 }],
  ])('rejects %j', (body) => {
    expect(() => parseCreateEvent(body)).toThrow(BadRequestException);
  });
});
