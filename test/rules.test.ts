import { describe, expect, it } from 'vitest';
import { BALLOONS, Ride, STEP, stars, type RideEvent } from '../src/rules';

const EASY = { perfect: 0.3, good: 0.6 };

/** Plays by changing over a fixed time after each turn, like a player with that reaction. */
function play(delay: number, seconds: number, ride = new Ride(EASY)) {
  const log: RideEvent[] = [];
  const queue: { at: number; held: boolean }[] = [];
  ride.setHeld(true);
  for (let t = 0; t < seconds; t += STEP) {
    ride.step();
    for (const event of ride.takeEvents()) {
      log.push(event);
      if (event.type === 'turn') queue.push({ at: ride.time + delay, held: event.forward });
    }
    while (queue[0] && ride.time >= queue[0].at) ride.setHeld(queue.shift()!.held);
    if (ride.phase === 'cleared' || ride.phase === 'failed') break;
  }
  return { ride, log };
}

describe('ride', () => {
  it('waits for the first hold', () => {
    const ride = new Ride(EASY);
    for (let i = 0; i < 600; i++) ride.step();
    expect(ride.angle).toBe(-0.2);
    expect(ride.phase).toBe('ready');
  });

  it('goes over the top with perfect timing, in about a minute, with three stars', () => {
    const { ride } = play(0.1, 200);
    expect(ride.phase).toBe('cleared');
    expect(ride.time).toBeGreaterThan(35);
    expect(ride.time).toBeLessThan(70);
    expect(ride.shoes).toBe(2);
    expect(stars(ride, 80)).toBe(3);
  });

  it('also gets there with only good timing, but slower', () => {
    const perfect = play(0.1, 300).ride;
    const good = play(0.45, 300).ride;
    expect(good.phase).toBe('cleared');
    expect(good.bestStreak).toBe(0);
    expect(good.time).toBeGreaterThan(perfect.time * 1.2);
  });

  it('gains nothing when the button is held or left alone', () => {
    for (const release of [false, true]) {
      const ride = new Ride(EASY);
      ride.setHeld(true);
      ride.step();
      if (release) ride.setHeld(false);
      for (let i = 0; i < 120 / STEP; i++) ride.step();
      expect(ride.maxHeight).toBeLessThan(0.12);
    }
  });

  it('gains nothing from mashing', () => {
    const ride = new Ride(EASY);
    for (let i = 0; i < 120 / STEP; i++) {
      if (i % 12 === 0) ride.setHeld(!ride.held);
      ride.step();
    }
    expect(ride.phase).toBe('riding');
    expect(ride.maxHeight).toBeLessThan(0.3);
  });

  it('takes both shoes and then ends the ride when high turns are missed', () => {
    const { ride, log } = play(0.1, 200, stopAbove(1));
    const lost = log.flatMap((e) => (e.type === 'shoeLost' ? [e.left] : []));
    expect(lost).toEqual([1, 0]);
    expect(ride.phase).toBe('failed');
    expect(stars(ride, 80)).toBe(0);
  });

  it('returns a shoe after four perfects', () => {
    const ride = new Ride(EASY);
    ride.shoes = 1;
    const { log } = play(0.1, 200, ride);
    const back = log.findIndex((e) => e.type === 'shoeBack');
    expect(back).toBeGreaterThan(0);
    expect(log.slice(0, back).filter((e) => e.type === 'judged').length).toBe(4);
  });

  it('stops the clock when the city is cleared', () => {
    const { ride } = play(0.1, 200);
    const { time } = ride;
    for (let i = 0; i < 5 / STEP; i++) ride.step();
    expect(ride.time).toBe(time);
  });

  it('bursts every balloon once on the way over, lowest first', () => {
    const { log } = play(0.1, 200);
    expect(log.flatMap((e) => (e.type === 'balloon' ? [e.index] : []))).toEqual(BALLOONS.map((_, i) => i));
  });

  it('bursts them all when going over backwards too', () => {
    const ride = new Ride(EASY);
    ride.setHeld(true);
    ride.speed = -2.4;
    for (let i = 0; i < 12 / STEP && ride.phase !== 'cleared'; i++) ride.step();
    expect(ride.phase).toBe('cleared');
    expect(ride.popped.size).toBe(BALLOONS.length);
  });

  it('leaves balloons above the highest point alone', () => {
    const ride = new Ride(EASY);
    ride.setHeld(true);
    for (let i = 0; i < 60 / STEP; i++) ride.step();
    expect(ride.popped.size).toBe(0);
  });

  it('forecasts the next stop closely for a player with good timing', () => {
    const ride = new Ride(EASY);
    const queue: { at: number; held: boolean }[] = [];
    let forecast: { angle: number; at: number } | null = null;
    let checked = 0;
    ride.setHeld(true);
    while (ride.phase === 'riding') {
      ride.step();
      for (const event of ride.takeEvents()) {
        if (event.type === 'bottom') {
          const next = ride.forecastTurn();
          forecast = next && { angle: next.angle, at: ride.time + next.time };
        }
        if (event.type === 'turn') {
          queue.push({ at: ride.time + 0.1, held: event.forward });
          if (!forecast) continue;
          expect(Math.abs(forecast.angle - ride.angle)).toBeLessThan(0.02);
          expect(Math.abs(forecast.at - ride.time)).toBeLessThan(0.1);
          checked++;
        }
      }
      while (queue[0] && ride.time >= queue[0].at) ride.setHeld(queue.shift()!.held);
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('judges each turn once', () => {
    const { log } = play(0.1, 200);
    const judged = log.filter((e) => e.type === 'judged').length;
    const turns = log.filter((e) => e.type === 'turn').length;
    // The ride can go over the top before the last turn is answered.
    expect(turns - judged).toBeLessThanOrEqual(1);
    expect(judged).toBeLessThanOrEqual(turns);
  });
});

/** A ride whose player walks away once it is this high. */
function stopAbove(height: number): Ride {
  const ride = new Ride(EASY);
  const setHeld = ride.setHeld.bind(ride);
  ride.setHeld = (held) => {
    if (ride.maxHeight < height) setHeld(held);
  };
  return ride;
}
