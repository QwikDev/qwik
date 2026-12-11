import { expect, test } from '@playwright/test';
import { ROUND_TRIP_PINS, type Fixture, type RoundTripPin } from './fixtures';
import { formatRoundTrips, type RoundTrip } from './gate';
import { coldClick } from './scenarios';

export const ROUND_TRIPS_PER_CLICK = 1;

export const expectRoundTrips = (roundTrips: RoundTrip[], pin?: RoundTripPin, label = '') =>
  expect
    .soft(roundTrips, `${label}${pin?.reason ?? ''}`)
    .toHaveLength(pin?.roundTrips ?? ROUND_TRIPS_PER_CLICK);

export const attachRoundTrips = (name: string, roundTrips: RoundTrip[], segmentsFrom?: string[]) =>
  test.info().attach(name, {
    body: formatRoundTrips(roundTrips, { segmentsFrom }),
    contentType: 'text/plain',
  });

const describeRoundTrips = (count: number) => {
  const noun = count === 1 ? 'round trip' : 'round trips';
  const overTheCap =
    count > ROUND_TRIPS_PER_CLICK ? `, over the cap of ${ROUND_TRIPS_PER_CLICK}` : '';
  return `${count} ${noun}${overTheCap}`;
};

export const defineColdClickTest = (fixture: Fixture) => {
  const pin = ROUND_TRIP_PINS[fixture.id];
  const pinned = describeRoundTrips(pin?.roundTrips ?? ROUND_TRIPS_PER_CLICK);
  test(`${fixture.id}: a cold click shows the result in ${pinned}`, async ({ page }) => {
    const roundTrips = await coldClick(page, fixture);
    await attachRoundTrips('round-trips.txt', roundTrips, fixture.sources);
    expectRoundTrips(roundTrips, pin);
  });
};
