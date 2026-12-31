import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './style.css';
import * as THREE from 'three';
import { air, sunDirection } from './atmosphere';
import { CITIES } from './cities';
import { SEAT_HEIGHT, World, type Detail } from './city';
import type { Flyby } from './flyers';
import { Hud } from './hud';
import { Pipeline } from './pipeline';
import { clearsNeeded, nextCity } from './progress';
import { Rider } from './rider';
import { BALLOONS, K, Ride, STEP, stars, type RideEvent } from './rules';
import { load, store } from './save';
import { Sound } from './sound';

const TOP_SPEED = 2 * Math.sqrt(K);

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const small = matchMedia('(pointer: coarse)').matches;
const detail: Detail = small
  ? { skyWidth: 2048, shadowSize: 2048, cityRadius: 1900, crowd: 0.5 }
  : { skyWidth: 4096, shadowSize: 4096, cityRadius: 2800, crowd: 1 };

const save = load();
const canvas = $('#view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;

const pipeline = new Pipeline(renderer, small ? 2 : 4);
const far = new THREE.PerspectiveCamera(80, 1, 1, 30000);
const near = new THREE.PerspectiveCamera(80, 1, 0.05, 1000);
const rider = new Rider();
pipeline.riderScene.add(rider.pivot);

const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.1, far: 8 });
sun.shadow.normalBias = 0.006;
sun.shadow.radius = 3;
/** Street and window light from below, which is most of what lights a person in a city at night. */
const cityGlow = new THREE.HemisphereLight('#ffe9d2', '#ffb878', 0);
pipeline.riderScene.add(sun, sun.target, cityGlow);

const hud = new Hud();
const sound = new Sound(CITIES[0]!);
sound.setMuted(save.muted);

let cityIndex = 0;
let world: World;
let ride = new Ride(CITIES[0]!.difficulty);
let screen: 'loading' | 'title' | 'riding' | 'paused' | 'result' = 'loading';
let timeScale = 1;
let resultAt = Infinity;
let said = new Set<string>();
let flybys = 0;

// --- Cities -----------------------------------------------------------------

async function openCity(index: number): Promise<void> {
  screen = 'loading';
  hud.show('loading');
  // Let the fade finish before the heavy work blocks the page.
  if (world) await new Promise((done) => setTimeout(done, 450));
  if (world?.weather) pipeline.riderScene.remove(world.weather.mesh);
  world?.dispose();

  cityIndex = index;
  const city = CITIES[index]!;
  world = new World(renderer, city, detail);
  if (world.weather) pipeline.riderScene.add(world.weather.mesh);
  rider.setChain(city.height, SEAT_HEIGHT);
  const night = city.sky.night;
  sun.color.set(city.sun.color);
  sun.intensity = city.sun.intensity * (night ? 1.8 : 0.85);
  pipeline.riderScene.environment = world.environment.texture;
  pipeline.riderScene.environmentIntensity = city.ambient * (night ? 1.1 : 1.05);
  cityGlow.intensity = night ? 1.1 : 0;
  pipeline.exposure = city.exposure;
  sound.setCity(city);
  hud.setCity(city);
  newRide();
  await Promise.all([renderer.compileAsync(world.scene, far), renderer.compileAsync(pipeline.riderScene, near)]);
  showTitle();
}

function newRide(): void {
  ride = new Ride(CITIES[cityIndex]!.difficulty);
  rider.reset();
  pipeline.cut();
  world.flyers.reset();
  flybys = 0;
  hud.shoes(2);
  hud.balloons(0, BALLOONS.length);
  hud.clearCaption();
  timeScale = 1;
  resultAt = Infinity;
  said = new Set();
}

function showTitle(): void {
  sound.stopMusic();
  if (ride.phase !== 'ready') newRide();
  hud.renderTitle(save, (i) => i !== cityIndex && void openCity(i));
  screen = 'title';
  hud.show('title');
}

function rideAgain(): void {
  newRide();
  screen = 'riding';
  hud.show('riding');
  hud.caption(CITIES[cityIndex]!.lines.start, 60);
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
  if (screen === 'riding') ride.setHeld(false);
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
  ($('#resume') as HTMLButtonElement).blur();
}

const stage = $('#stage');
stage.addEventListener('pointerdown', (event) => {
  if ((event.target as Element).closest('button, a') || event.button !== 0) return;
  press();
});
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
stage.addEventListener('contextmenu', (event) => event.preventDefault());

addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    if (screen === 'paused') resume();
    else pause();
    return;
  }
  if (event.code !== 'Space' || (screen !== 'title' && screen !== 'riding')) return;
  if (screen === 'title' && document.activeElement instanceof HTMLButtonElement) return;
  event.preventDefault();
  if (!event.repeat) press();
});
addEventListener('keyup', (event) => {
  if (event.code === 'Space') release();
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause());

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
function toggle(key: 'muted' | 'metric' | 'comfort', button: string): void {
  $(button).addEventListener('click', () => {
    save[key] = !save[key];
    store(save);
    renderTools();
    sound.setMuted(save.muted);
    if (screen === 'title') hud.renderTitle(save, (i) => i !== cityIndex && void openCity(i));
    // Keeps the space bar for swinging.
    $(button).blur();
  });
}
toggle('muted', '#sound');
toggle('metric', '#units');
toggle('comfort', '#comfort');
renderTools();

// --- What happens during a ride ----------------------------------------------

function say(key: keyof (typeof CITIES)[number]['lines'], seconds?: number): void {
  if (said.has(key)) return;
  said.add(key);
  hud.caption(CITIES[cityIndex]!.lines[key], seconds);
}

const restingFov = () => (innerHeight > innerWidth ? 84 : 68);

let flyby: Flyby | null = null;

/** Sends birds or a helicopter to meet the rider at the next turn, one kind after the other. */
function sendFlyby(): void {
  flyby = null;
  const turn = ride.forecastTurn();
  if (!turn || Math.abs(turn.angle) < 0.6) return;
  const wanted: Flyby = flybys % 2 ? 'helicopter' : 'birds';
  // The view at the turn, where the swing has no speed to widen it.
  const viewWidth = Math.tan(THREE.MathUtils.degToRad(restingFov() / 2)) * near.aspect;
  flyby = world.flyers.launch(wanted, turn, viewWidth) ?? world.flyers.launch('birds', turn, viewWidth);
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
      world.flyers.pop(event.index);
      rider.burstBalloons();
      hud.balloons(event.popped, BALLOONS.length);
      sound.pop();
      break;
    case 'judged':
      hud.verdict(event.judgement, event.streak, event.offset);
      sound.judged(event.judgement, event.streak);
      if (event.judgement === 'miss') navigator.vibrate?.(60);
      break;
    case 'shoeLost':
      rider.loseShoe();
      hud.shoes(event.left);
      sound.shoe(false);
      hud.caption(event.left ? 'Please hold on\nto your shoes.' : 'That was your\nlast shoe.');
      break;
    case 'shoeBack':
      rider.returnShoe();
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

function finish(): void {
  const city = CITIES[cityIndex]!;
  const won = ride.phase === 'cleared';
  const count = stars(ride, city.par);
  if (won) {
    const old = save.best[city.id];
    save.best[city.id] = { stars: Math.max(count, old?.stars ?? 0), time: Math.min(ride.time, old?.time ?? Infinity) };
    store(save);
  }
  const top = ride.maxHeight * city.height + SEAT_HEIGHT;
  const missing = ride.shoes < 2 ? 'Bring both shoes home for another star.' : `Go over in ${city.par} seconds for another star.`;
  screen = 'result';
  hud.result({
    title: won ? 'Over the top' : 'Barefoot',
    line: won ? (count === 3 ? 'A flawless ride.' : missing) : 'You ran out of shoes. Change over right at the turn.',
    stars: count,
    stats: [
      ['Time', `${ride.time.toFixed(1)} s`],
      ['Highest', save.metric ? `${Math.round(top)} m` : `${Math.round(top * 3.28084).toLocaleString('en-US')} ft`],
      ['Best streak', String(ride.bestStreak)],
      ['Balloons', `${ride.popped.size}/${BALLOONS.length}`],
    ],
    next: won && clearsNeeded(save.best, cityIndex + 1) === 0 ? `Fly to ${CITIES[cityIndex + 1]!.name}` : null,
  });
}

// --- Drawing ------------------------------------------------------------------

let quality = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
function resize(): void {
  renderer.setPixelRatio(quality);
  renderer.setSize(innerWidth, innerHeight, false);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  pipeline.resize(size.x, size.y);
  far.aspect = near.aspect = innerWidth / innerHeight;
}
addEventListener('resize', resize);
resize();

let slowFrames = 0;
let countedFrames = 0;
/** Lowers resolution when a good share of recent frames ran long. */
function watchFrameRate(ms: number): void {
  countedFrames++;
  if (ms > 21) slowFrames++;
  if (countedFrames < 90) return;
  if (slowFrames > 45 && quality > 0.6) {
    quality = Math.max(0.6, quality * 0.85);
    resize();
  }
  slowFrames = countedFrames = 0;
}

const tilt = new THREE.Quaternion();
const euler = new THREE.Euler();
let shownRush = 0;
/** 1 while waiting to start: looks up at the tower instead of down at the path. */
let lookUp = 1;

function draw(angle: number, dt: number, seconds: number): void {
  const city = CITIES[cityIndex]!;
  const rush = Math.min(1, Math.abs(ride.speed) / TOP_SPEED);
  shownRush += (rush - shownRush) * (1 - Math.exp(-6 * dt));
  lookUp += ((ride.phase === 'ready' ? 1 : 0) - lookUp) * (1 - Math.exp(-1.6 * dt));
  const portrait = innerWidth < innerHeight;
  const calm = save.comfort;

  rider.update(angle, ride.lean, rush, dt);
  rider.pivot.updateMatrixWorld(true);
  rider.head.matrixWorld.decompose(near.position, near.quaternion, near.scale);
  const shake = calm ? 0 : 0.0075 * shownRush ** 2;
  euler.set(
    (portrait ? -0.24 : -0.2) + 0.04 * ride.lean + 0.3 * lookUp + shake * Math.sin(seconds * 47) + shake * 0.6 * Math.sin(seconds * 83),
    shake * Math.sin(seconds * 39 + 1),
    shake * 1.4 * Math.sin(seconds * 31 + 2),
  );
  near.quaternion.multiply(tilt.setFromEuler(euler));
  near.scale.setScalar(1);
  near.fov = restingFov() + (calm ? 0 : 13 * shownRush);
  far.fov = near.fov;
  far.position.copy(near.position);
  far.quaternion.copy(near.quaternion);
  // Further out when high up keeps distant roofs steady, but never so far that it cuts into birds or balloons.
  far.near = THREE.MathUtils.clamp(near.position.y * 0.12, 0.7, 2);
  for (const camera of [near, far]) {
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  sun.target.position.copy(near.position).addScaledVector(new THREE.Vector3(0, -0.45, -0.55).applyQuaternion(rider.pivot.quaternion), 1);
  sun.position.copy(sun.target.position).addScaledVector(sunDirection(city.sun.azimuth, city.sun.lightElevation), 4);

  world.weather?.update(near.position, dt);
  world.flyers.update(near.position, dt);
  sound.helicopter(world.flyers.engine.level, world.flyers.engine.pan);
  air.time.value = seconds;
  pipeline.shutter = calm ? 0 : 0.9;
  pipeline.rush = calm ? 0 : shownRush;
  renderer.info.reset();
  pipeline.render(world.scene, far, near, dt);
}

let last = performance.now();
let owed = 0;
let previousAngle = ride.angle;

function frame(now: number): void {
  const ms = now - last;
  last = now;
  // A long gap means the tab was away. Do not try to catch up.
  const dt = Math.min(ms / 1000, 0.05);
  if (screen === 'loading') return;
  if (ms < 200) watchFrameRate(ms);

  if (screen !== 'paused') {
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
  const step = ride.angle - previousAngle;
  // Clearing takes a whole turn off the angle, which is not real movement.
  const angle = Math.abs(step) > 1 ? ride.angle : previousAngle + step * (owed / STEP);
  draw(angle, screen === 'paused' ? 0 : dt, now / 1000);

  const swinging = screen === 'riding' || screen === 'title';
  sound.update(swinging ? shownRush : shownRush * 0.5, Math.min(1, ride.maxHeight / 1.6));
  if (screen === 'riding') hud.update(ride, amplitude(), save.metric);
  if (now >= resultAt && screen === 'riding') {
    resultAt = Infinity;
    finish();
  }
}

/** How far this swing will go if nothing changes. */
function amplitude(): number {
  const c = Math.cos(ride.angle) - ride.speed ** 2 / (2 * K);
  return c <= -1 ? Math.PI : Math.acos(c);
}

void document.fonts.ready.then(() => openCity(nextCity(save.best)));
renderer.setAnimationLoop(frame);

if (import.meta.env.DEV) {
  // For looking at any moment of a ride without playing up to it.
  Object.assign(window, {
    game: {
      openCity,
      press,
      release,
      get ride() { return ride; },
      get world() { return world; },
      camera: near,
      info: renderer.info,
      still(angle: number, speed = 0, lean = 1) {
        renderer.setAnimationLoop(null);
        Object.assign(ride, { angle, speed, lean });
        shownRush = Math.min(1, Math.abs(speed) / TOP_SPEED);
        draw(angle - speed / 60, 1 / 60, 1);
        draw(angle, 1 / 60, 1 + 1 / 60);
        hud.update(ride, amplitude(), save.metric);
      },
    },
  });
}
