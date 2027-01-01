import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './style.css';
import { CITIES, SEAT_HEIGHT, type City } from './cities';
import { $ } from './dom';
import type { Flyby } from './flyers';
import { Hud } from './hud';
import { clearsNeeded, nextCity } from './progress';
import { BALLOONS, Ride, STEP, stars, TOP_SPEED, type RideEvent } from './rules';
import { load, store, type Save } from './save';
import { Sound } from './sound';
import { formatHeight } from './units';
import { View } from './view';

/** Runs the game: which screen is showing, what the player presses, and what each moment of a ride sets off. */

const save = load();
const view = new View($<HTMLCanvasElement>('#view'));
const hud = new Hud();
const sound = new Sound(CITIES[0]!);
sound.setMuted(save.muted);

let cityIndex = 0;
let city: City = CITIES[0]!;
let ride = new Ride(city.difficulty);
let screen: 'loading' | 'title' | 'riding' | 'paused' | 'result' = 'loading';
/** Below 1 is slow motion. */
let timeScale = 1;
/** When to show the result, on the clock of the frames. */
let resultAt = Infinity;
/** Lines already said on this ride. */
let said = new Set<keyof City['lines'] | Flyby>();
/** What is on its way to the next turn, and how many have come before. */
let flyby: Flyby | null = null;
let flybys = 0;

// --- Screens ----------------------------------------------------------------

async function openCity(index: number): Promise<void> {
  const first = !view.world;
  screen = 'loading';
  hud.show('loading');
  // The heavy work blocks the page, so let the loading screen show first, and the old city fade out.
  await new Promise((done) => requestAnimationFrame(() => setTimeout(done, first ? 0 : 450)));

  cityIndex = index;
  city = CITIES[index]!;
  view.buildCity(city);
  sound.setCity(city);
  hud.setCity(city);
  newRide();
  await view.compile();
  // One frame behind the loading screen builds what is left, such as shadows.
  view.draw(ride, ride.angle, 0, performance.now() / 1000, save.comfort);
  showTitle();
}

function newRide(): void {
  ride = new Ride(city.difficulty);
  view.reset();
  hud.shoes(2);
  hud.balloons(0, BALLOONS.length);
  hud.clearCaption();
  timeScale = 1;
  resultAt = Infinity;
  said = new Set();
  flybys = 0;
}

function showTitle(): void {
  sound.stopMusic();
  if (ride.phase !== 'ready') newRide();
  renderTitle();
  screen = 'title';
  hud.show('title');
}

function renderTitle(): void {
  hud.renderTitle(save, (i) => i !== cityIndex && void openCity(i));
}

function rideAgain(): void {
  newRide();
  screen = 'riding';
  hud.show('riding');
  hud.caption(city.lines.start, 60);
}

function pause(): void {
  if (screen !== 'riding' || ride.phase === 'ready') return;
  ride.setHeld(false);
  screen = 'paused';
  hud.show('paused');
  sound.pause();
  $('#resume').focus({ preventScroll: true });
}

function resume(): void {
  screen = 'riding';
  hud.show(ride.phase === 'riding' ? 'riding' : 'finale');
  sound.resume();
  $('#resume').blur();
}

function showResult(): void {
  const won = ride.phase === 'cleared';
  const count = stars(ride, city.par);
  if (won) {
    const old = save.best[city.id];
    save.best[city.id] = { stars: Math.max(count, old?.stars ?? 0), time: Math.min(ride.time, old?.time ?? Infinity) };
    store(save);
  }
  screen = 'result';
  hud.result({
    title: won ? 'Over the top' : 'Barefoot',
    line: resultLine(won, count),
    stars: count,
    stats: [
      ['Time', `${ride.time.toFixed(1)} s`],
      ['Highest', formatHeight(ride.maxHeight * city.height + SEAT_HEIGHT, save.metric)],
      ['Best streak', String(ride.bestStreak)],
      ['Balloons', `${ride.popped.size}/${BALLOONS.length}`],
    ],
    next: won && clearsNeeded(save.best, cityIndex + 1) === 0 ? `Fly to ${CITIES[cityIndex + 1]!.name}` : null,
  });
}

function resultLine(won: boolean, count: number): string {
  if (!won) return 'You ran out of shoes. Change over right at the turn.';
  if (count === 3) return 'A flawless ride.';
  if (ride.shoes < 2) return 'Bring both shoes home for another star.';
  return `Go over in ${city.par} seconds for another star.`;
}

// --- Input ------------------------------------------------------------------

function press(): void {
  sound.unlock();
  if (screen === 'title') {
    screen = 'riding';
    hud.show('riding');
  }
  if (screen === 'riding') ride.setHeld(true);
}

function release(): void {
  if (screen !== 'riding') return;
  sound.unlock();
  ride.setHeld(false);
}

const stage = $('#stage');
const onControl = (event: Event) => (event.target as Element).closest('button, a') !== null;
stage.addEventListener('pointerdown', (event) => {
  if (onControl(event) || event.button !== 0) return;
  // A finger starts the ride on its way up, below.
  if (screen === 'title' && event.pointerType === 'touch') return;
  press();
});
// iPhones allow sound after a short tap but never after a long hold, so a touch ride starts with a tap.
stage.addEventListener('pointerup', (event) => {
  if (screen !== 'title' || event.pointerType !== 'touch' || onControl(event)) return;
  sound.unlock();
  rideAgain();
});
stage.addEventListener('contextmenu', (event) => event.preventDefault());
addEventListener('pointerup', release);
addEventListener('pointercancel', release);

addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    if (screen === 'paused') resume();
    else pause();
    return;
  }
  if (event.code !== 'Space' || (screen !== 'title' && screen !== 'riding')) return;
  // On the title, space still presses a focused button.
  if (screen === 'title' && document.activeElement instanceof HTMLButtonElement) return;
  event.preventDefault();
  if (!event.repeat) press();
});
addEventListener('keyup', (event) => {
  if (event.code === 'Space') release();
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    // Only a ride can be paused, but no screen may be heard from a hidden page.
    sound.pause();
  } else if (screen !== 'paused') sound.resume();
});

$('#resume').addEventListener('click', resume);
$('#quit').addEventListener('click', () => {
  sound.resume();
  showTitle();
});
$('#home').addEventListener('click', showTitle);
$('#again').addEventListener('click', rideAgain);
$('#next').addEventListener('click', () => void openCity(cityIndex + 1));

function renderTools(): void {
  $('#sound').setAttribute('aria-pressed', String(!save.muted));
  $('#comfort').setAttribute('aria-pressed', String(save.comfort));
  $('#units').textContent = save.metric ? 'm' : 'ft';
  $('#units').setAttribute('aria-label', save.metric ? 'Units: metres' : 'Units: feet');
}

function bindToggle(selector: string, setting: keyof Omit<Save, 'best'>): void {
  const button = $(selector);
  button.addEventListener('click', () => {
    save[setting] = !save[setting];
    store(save);
    renderTools();
    sound.setMuted(save.muted);
    if (screen === 'title') renderTitle();
    // Keeps the space bar for swinging.
    button.blur();
  });
}
bindToggle('#sound', 'muted');
bindToggle('#units', 'metric');
bindToggle('#comfort', 'comfort');
renderTools();

// --- What happens during a ride ----------------------------------------------

/** Each line is said once a ride. */
function say(line: keyof City['lines'], seconds?: number): void {
  if (said.has(line)) return;
  said.add(line);
  hud.caption(city.lines[line], seconds);
}

/** Sends birds or a helicopter to meet the rider at the next turn, one kind after the other. */
function sendFlyby(): void {
  flyby = null;
  const turn = ride.forecastTurn();
  if (!turn || Math.abs(turn.angle) < 0.6) return;
  const { flyers } = view.world;
  const wanted: Flyby = flybys % 2 ? 'helicopter' : 'birds';
  flyby = flyers.launch(wanted, turn, view.widthAtTurn) ?? flyers.launch('birds', turn, view.widthAtTurn);
  // A helicopter that did not fit gets the next turn.
  if (flyby === wanted) flybys++;
}

function greetFlyby(): void {
  // Never talks over the ride's own lines.
  if (!flyby || said.has(flyby) || hud.speaking) return;
  said.add(flyby);
  hud.caption(flyby === 'birds' ? 'Birds have\nright of way.' : 'Traffic report:\nyou.', 2.4);
}

function react(event: RideEvent, now: number): void {
  switch (event.type) {
    case 'start':
      sound.startMusic();
      say('start');
      break;
    case 'turn':
      sound.creak(Math.min(1, ride.height));
      greetFlyby();
      break;
    case 'balloon':
      view.world.flyers.pop(event.index);
      view.rider.burstBalloons();
      hud.balloons(event.popped, BALLOONS.length);
      sound.pop();
      break;
    case 'judged':
      hud.verdict(event.judgement, event.streak, event.offset);
      sound.judged(event.judgement, event.streak);
      if (event.judgement === 'miss') navigator.vibrate?.(60);
      break;
    case 'shoeLost':
      view.rider.loseShoe();
      hud.shoes(event.left);
      sound.shoe(false);
      hud.caption(event.left ? 'Please hold on\nto your shoes.' : 'That was your\nlast shoe.');
      break;
    case 'shoeBack':
      view.rider.returnShoe();
      hud.shoes(event.left);
      sound.shoe(true);
      hud.caption('Your shoe\nhas arrived.');
      break;
    case 'bottom':
      if (ride.phase !== 'riding') break;
      sendFlyby();
      if (ride.maxHeight > 0.12) say('early');
      if (ride.maxHeight > 0.5) say('half');
      if (ride.maxHeight > 1.02) say('tower');
      break;
    case 'over':
      hud.show('finale');
      say('over', 3.4);
      sound.over();
      timeScale = 0.4;
      break;
    case 'cleared':
      sound.stopMusic();
      resultAt = now + 1500;
      break;
    case 'failed':
      hud.show('finale');
      sound.stopMusic();
      sound.failed();
      resultAt = now + 1900;
      break;
  }
}

// --- Frames -------------------------------------------------------------------

let last = performance.now();
/** Time that has passed but is not yet played, always less than one step. */
let owed = 0;
let previousAngle = ride.angle;

function frame(now: number): void {
  const ms = now - last;
  last = now;
  // A long gap means the tab was away. Do not try to catch up.
  const dt = Math.min(ms / 1000, 0.05);
  if (screen === 'loading') return;
  if (ms < 200) view.watchFrameRate(ms);

  if (screen !== 'paused') play(dt, now);
  const step = ride.angle - previousAngle;
  // Clearing takes a whole turn off the angle, which is not real movement.
  const angle = Math.abs(step) > 1 ? ride.angle : previousAngle + step * (owed / STEP);
  view.draw(ride, angle, screen === 'paused' ? 0 : dt, now / 1000, save.comfort);

  sound.update(view.rush, Math.min(1, ride.maxHeight / 1.6), screen === 'riding');
  sound.helicopter(view.world.flyers.engine.level, view.world.flyers.engine.pan);
  if (screen === 'riding') hud.update(ride, save.metric);
  if (now >= resultAt && screen === 'riding') {
    resultAt = Infinity;
    showResult();
  }
}

/** Moves the ride on in fixed steps, so it is the same at any frame rate. */
function play(dt: number, now: number): void {
  // Slow motion over the top eases back as the swing starts to drop.
  timeScale += (1 - timeScale) * (1 - Math.exp(-0.9 * dt));
  owed += dt * timeScale;
  while (owed >= STEP) {
    owed -= STEP;
    previousAngle = ride.angle;
    ride.step();
    for (const event of ride.takeEvents()) react(event, now);
  }
}

void openCity(nextCity(save.best));
view.setLoop(frame);

if (import.meta.env.DEV) {
  // In the browser console: `game.openCity(4)`, or `game.still(2, 1)` to freeze any moment of a ride.
  Object.assign(window, {
    game: {
      openCity,
      press,
      release,
      get ride() { return ride; },
      get world() { return view.world; },
      get info() { return view.info; },
      still(angle: number, speed = 0, lean = 1) {
        view.setLoop(null);
        Object.assign(ride, { angle, speed, lean });
        view.rush = Math.min(1, Math.abs(speed) / TOP_SPEED);
        // Two frames, so motion blur has something to compare with.
        view.draw(ride, angle - speed / 60, 1 / 60, 1, save.comfort);
        view.draw(ride, angle, 1 / 60, 1 + 1 / 60, save.comfort);
        hud.update(ride, save.metric);
      },
    },
  });
}
