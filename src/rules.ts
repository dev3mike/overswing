/**
 * The ride, with no graphics. Angle 0 hangs straight down, positive is forward,
 * and ±π is straight up. Everything is in radians and seconds, so the same rules
 * fit any chain length.
 */

export const STEP = 1 / 120;
const PERIOD = 6.5;
/** Gravity divided by chain length, chosen so a small swing takes PERIOD. */
const GRAVITY = (2 * Math.PI / PERIOD) ** 2;
/** The speed at the bottom after falling from straight up. */
export const TOP_SPEED = 2 * Math.sqrt(GRAVITY);

const START_ANGLE = -0.2;
/** How hard leaning pushes, and how much each step of a streak adds to that. */
const PUSH = 0.062;
const PUSH_PER_STREAK = 0.14;
const MAX_STREAK_BONUS = 6;
/** Drag during a ride, and once it is over and the swing settles. */
const AIR = 0.006;
const BRAKES = 0.35;
const LEAN_SPEED = 9;
/** Turns further from the change of hold than this are not connected to it. */
const LATE_LIMIT = 0.9;
/** Height, in towers, above which a miss costs a shoe. */
const SHOE_RISK_HEIGHT = 0.5;
const PERFECTS_PER_SHOE = 4;
/** Angles at which bunches of balloons hang along the swing's path. */
export const BALLOONS = [0.42, 0.62, 0.86, 1.12, 1.42, 1.76, 2.15, 2.6];

export interface Difficulty {
  /** Seconds either side of the turn that count as perfect and as good. */
  perfect: number;
  good: number;
}

export type Judgement = 'perfect' | 'good' | 'miss';
export type Phase = 'ready' | 'riding' | 'over' | 'cleared' | 'failed';

export type RideEvent =
  | { type: 'start' }
  /** `offset` is seconds from the turn, negative when early. */
  | { type: 'judged'; judgement: Judgement; streak: number; offset: number }
  | { type: 'shoeLost'; left: number }
  | { type: 'shoeBack'; left: number }
  | { type: 'turn'; forward: boolean }
  | { type: 'bottom' }
  | { type: 'balloon'; index: number; popped: number }
  | { type: 'over' }
  | { type: 'cleared' }
  | { type: 'failed' };

export class Ride {
  phase: Phase = 'ready';
  angle = START_ANGLE;
  speed = 0;
  held = false;
  /** Smoothed body position: 1 leaning back with legs out, -1 tucked. */
  lean = -1;
  time = 0;
  shoes = 2;
  streak = 0;
  bestStreak = 0;
  maxHeight = 0;
  readonly popped = new Set<number>();

  private perfectsTowardShoe = 0;
  private changedAt = -Infinity;
  /** The last turn, while it still waits for the player to change over. */
  private openTurn: { time: number; wantsHold: boolean } | null = null;
  /** How high the last turn was. A miss is priced by this, not by where the swing is when it is noticed. */
  private turnHeight = 0;
  private events: RideEvent[] = [];

  readonly difficulty: Difficulty;

  constructor(difficulty: Difficulty) {
    this.difficulty = difficulty;
  }

  /** Height of the seat in chain lengths: 0 at the bottom, 1 level, 2 over the top. */
  get height(): number {
    return 1 - Math.cos(this.angle);
  }

  /** How far this swing will go if nothing changes, as an angle. */
  get amplitude(): number {
    const cosine = Math.cos(this.angle) - this.speed ** 2 / (2 * GRAVITY);
    return cosine <= -1 ? Math.PI : Math.acos(cosine);
  }

  /** Whether holding adds height right now. */
  get shouldHold(): boolean {
    if (this.openTurn) return this.openTurn.wantsHold;
    return this.phase === 'ready' || this.speed > 0;
  }

  setHeld(held: boolean): void {
    if (held === this.held) return;
    this.held = held;
    this.changedAt = this.time;
    if (this.phase === 'ready' && held) {
      this.phase = 'riding';
      this.events.push({ type: 'start' });
      return;
    }
    if (this.phase === 'riding' && this.openTurn?.wantsHold === held) {
      this.judge(this.time - this.openTurn.time);
    }
  }

  step(): void {
    if (this.phase === 'ready') return;
    // The clock stops with the ride. The swing itself keeps moving behind the result.
    if (this.phase === 'riding' || this.phase === 'over') this.time += STEP;

    const playing = this.phase === 'riding';
    const leanTarget = playing ? (this.held ? 1 : -1) : 0;
    this.lean += (leanTarget - this.lean) * (1 - Math.exp(-LEAN_SPEED * STEP));

    const push = playing ? this.push(this.lean, this.speed) : 0;
    const drag = this.phase === 'cleared' || this.phase === 'failed' ? BRAKES : AIR;

    const before = { angle: this.angle, speed: this.speed };
    this.speed += (-GRAVITY * Math.sin(this.angle) + push - drag * this.speed) * STEP;
    this.angle += this.speed * STEP;
    this.maxHeight = Math.max(this.maxHeight, this.height);
    if (playing || this.phase === 'over') this.popBalloons(before.angle);

    if (Math.sign(before.angle) !== Math.sign(this.angle)) {
      this.events.push({ type: 'bottom' });
    }

    if (playing) {
      if (Math.abs(this.angle) >= Math.PI) {
        this.phase = 'over';
        this.openTurn = null;
        this.events.push({ type: 'over' });
        return;
      }
      if (before.speed !== 0 && Math.sign(before.speed) !== Math.sign(this.speed)) this.turn(this.speed > 0);
      if (this.openTurn && this.time - this.openTurn.time > LATE_LIMIT) this.judge(Infinity);
    } else if (this.phase === 'over' && Math.abs(this.angle) >= 2 * Math.PI) {
      // The same place, one turn less, so the swing can settle around the bottom.
      this.angle -= Math.sign(this.angle) * 2 * Math.PI;
      this.phase = 'cleared';
      this.events.push({ type: 'cleared' });
    }
  }

  /** Where and when the swing will next stop if the player keeps pumping well, or null if it goes over the top. */
  forecastTurn(): { angle: number; time: number } | null {
    let { angle, speed } = this;
    const way = Math.sign(speed);
    if (this.phase !== 'riding' || way === 0) return null;
    for (let time = STEP; time < 20; time += STEP) {
      speed += (-GRAVITY * Math.sin(angle) + this.push(way, speed) - AIR * speed) * STEP;
      angle += speed * STEP;
      if (Math.abs(angle) >= Math.PI) return null;
      if (Math.sign(speed) !== way) return { angle, time };
    }
    return null;
  }

  takeEvents(): RideEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  private push(lean: number, speed: number): number {
    // A streak helps good pumping only: pushing against the motion is never boosted.
    const boost = lean * speed > 0 ? 1 + PUSH_PER_STREAK * Math.min(this.streak, MAX_STREAK_BONUS) : 1;
    return PUSH * lean * boost;
  }

  private popBalloons(from: number): void {
    // Going over backwards passes the same places at a whole turn less.
    const turn = this.angle < -Math.PI ? 2 * Math.PI : 0;
    const low = Math.min(from, this.angle) + turn;
    const high = Math.max(from, this.angle) + turn;
    BALLOONS.forEach((at, index) => {
      if (at < low || at > high || this.popped.has(index)) return;
      this.popped.add(index);
      this.events.push({ type: 'balloon', index, popped: this.popped.size });
    });
  }

  private turn(forward: boolean): void {
    // A turn the player never answered is a miss, even if the next one comes early.
    if (this.openTurn) this.judge(Infinity);
    if (this.phase !== 'riding') return;
    this.turnHeight = this.height;
    this.events.push({ type: 'turn', forward });
    this.openTurn = { time: this.time, wantsHold: forward };
    const early = this.time - this.changedAt;
    if (this.held === forward && early <= LATE_LIMIT) this.judge(-early);
  }

  private judge(offset: number): void {
    this.openTurn = null;
    const distance = Math.abs(offset);
    const judgement: Judgement =
      distance <= this.difficulty.perfect ? 'perfect' : distance <= this.difficulty.good ? 'good' : 'miss';

    if (judgement === 'perfect') {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    } else if (judgement === 'miss') {
      this.streak = 0;
      this.perfectsTowardShoe = 0;
    }
    this.events.push({ type: 'judged', judgement, streak: this.streak, offset });

    if (judgement === 'perfect' && this.shoes < 2 && ++this.perfectsTowardShoe >= PERFECTS_PER_SHOE) {
      this.perfectsTowardShoe = 0;
      this.shoes++;
      this.events.push({ type: 'shoeBack', left: this.shoes });
    }
    if (judgement === 'miss' && this.turnHeight > SHOE_RISK_HEIGHT) {
      if (this.shoes === 0) {
        this.phase = 'failed';
        this.events.push({ type: 'failed' });
      } else {
        this.shoes--;
        this.events.push({ type: 'shoeLost', left: this.shoes });
      }
    }
  }
}

/** One for going over, one for both shoes, one for beating par. */
export function stars(ride: Ride, par: number): number {
  if (ride.phase !== 'cleared') return 0;
  return 1 + (ride.shoes === 2 ? 1 : 0) + (ride.time <= par ? 1 : 0);
}
