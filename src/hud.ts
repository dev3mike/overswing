import { CITIES, SEAT_HEIGHT, type City } from './cities';
import { $ } from './dom';
import { BALLOON, OUTLINES, SHOE, STAR } from './icons';
import { clearsNeeded } from './progress';
import type { Judgement, Ride } from './rules';
import type { Save } from './save';
import { formatHeight, formatSpeed, heightParts } from './units';

export type Screen = 'loading' | 'title' | 'riding' | 'finale' | 'result' | 'paused';

export interface Result {
  title: string;
  line: string;
  stars: number;
  stats: [label: string, value: string][];
  /** Text of the button to the next city, if there is one. */
  next: string | null;
}

/** The timing cue is a shallow curve, like the swing seen from the side. t runs from -1 at the back to 1 at the front. */
const ARC = 118;
const cuePoint = (t: number): [number, number] => [160 + ARC * t, 66 - 46 * t * t];
const cueArc = (from: number, to: number) => {
  const points = Array.from({ length: 13 }, (_, i) => cuePoint(from + ((to - from) * i) / 12).map((n) => n.toFixed(1)).join(' '));
  return `M${points.join('L')}`;
};

function verdictText(judgement: Judgement, streak: number, offset: number): string {
  if (judgement === 'miss') return 'Missed';
  if (judgement === 'good') return offset < 0 ? 'A bit early' : 'A bit late';
  return streak > 1 ? `Perfect ×${streak}` : 'Perfect';
}

function starText(stars: number): string {
  return '★'.repeat(stars) + '☆'.repeat(3 - stars);
}

/** Everything drawn as HTML and SVG over the 3D view. */
export class Hud {
  private captionTimer = 0;
  private city = CITIES[0]!;
  private readonly cue = $('#cue');
  private readonly cueDot = $<SVGCircleElement>('#cue-dot');
  private readonly cueWord = $('#cue-word');
  private readonly gauge = $('#gauge');
  private readonly reading = $('#reading');

  constructor() {
    $('#cue-back').setAttribute('d', cueArc(-1, -0.04));
    $('#cue-front').setAttribute('d', cueArc(0.04, 1));
    $('#shoes').innerHTML = SHOE + SHOE;
  }

  show(screen: Screen): void {
    document.body.dataset.screen = screen;
  }

  setCity(city: City): void {
    this.city = city;
    for (const path of document.querySelectorAll('#tower-low path, #tower-high path')) path.setAttribute('d', OUTLINES[city.landmark]);
    $('#city-name').textContent = city.name;
  }

  renderTitle(save: Save, choose: (index: number) => void): void {
    $('#city-tower').textContent = `${this.city.tower}, ${formatHeight(this.city.height, save.metric)}`;
    $('#cities').replaceChildren(
      ...CITIES.map((city, i) => {
        const button = document.createElement('button');
        const best = save.best[city.id];
        const needed = clearsNeeded(save.best, i);
        button.disabled = needed > 0;
        if (city === this.city) button.setAttribute('aria-current', 'true');
        const note = document.createElement('small');
        note.textContent = best ? starText(best.stars) : needed ? `Clear ${needed} more` : 'New';
        if (best) note.setAttribute('aria-label', `${best.stars} of 3 stars`);
        button.append(city.name, note);
        button.addEventListener('click', () => choose(i));
        return button;
      }),
    );
  }

  caption(text: string, seconds = 3): void {
    const caption = $('#caption');
    caption.textContent = text;
    caption.classList.add('on');
    clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => caption.classList.remove('on'), seconds * 1000);
  }

  clearCaption(): void {
    clearTimeout(this.captionTimer);
    $('#caption').classList.remove('on');
  }

  /** Whether a caption is on screen. */
  get speaking(): boolean {
    return $('#caption').classList.contains('on');
  }

  balloons(popped: number, all: number): void {
    $('#balloons').innerHTML = `${BALLOON}<b>${popped}</b>/${all}`;
  }

  verdict(judgement: Judgement, streak: number, offset: number): void {
    const verdict = $('#verdict');
    verdict.textContent = verdictText(judgement, streak, offset);
    verdict.className = judgement;
    void verdict.offsetWidth; // Restarts the animation when two verdicts follow closely.
    verdict.classList.add('pop');
  }

  shoes(left: number): void {
    document.querySelectorAll('#shoes svg').forEach((shoe, i) => shoe.classList.toggle('off', i >= left));
  }

  update(ride: Ride, metric: boolean): void {
    const { height } = ride;
    const [value, unit] = heightParts(height * this.city.height + SEAT_HEIGHT, metric);
    $('#height').textContent = value;
    $('#height-unit').textContent = unit;
    $('#speed').textContent = formatSpeed(Math.abs(ride.speed) * this.city.height, metric);

    // Two towers stacked: the first fills up to its tip, then the second.
    const low = Math.min(1, height);
    const high = Math.max(0, height - 1);
    const inset = (share: number) => `inset(${((1 - share) * 100).toFixed(2)}% 0 0 0)`;
    $<SVGPathElement>('#tower-low .fill').style.clipPath = inset(low);
    $<SVGPathElement>('#tower-high .fill').style.clipPath = inset(high);
    this.gauge.classList.toggle('above', ride.maxHeight > 0.98);
    this.reading.style.bottom = `${(height / 2) * 94}%`;

    const [x, y] = cuePoint(Math.max(-1, Math.min(1, ride.angle / Math.max(ride.amplitude, 0.05))));
    this.cueDot.setAttribute('cx', x.toFixed(1));
    this.cueDot.setAttribute('cy', y.toFixed(1));
    const push = ride.shouldHold;
    this.cue.classList.toggle('push', push);
    this.cue.classList.toggle('right', push === ride.held);
    const word = push ? 'Hold' : 'Let go';
    if (this.cueWord.textContent !== word) this.cueWord.textContent = word;
  }

  result(options: Result): void {
    $('#result-title').textContent = options.title;
    $('#result-line').textContent = options.line;
    $('#result-stars').innerHTML = [0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" class="${i < options.stars ? 'won' : ''}">${STAR}</svg>`).join('');
    $('#result-stars').setAttribute('aria-label', `${options.stars} of 3 stars`);
    $('#result-stats').replaceChildren(
      ...options.stats.map(([label, value]) => {
        const group = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        group.append(dt, dd);
        return group;
      }),
    );
    const next = $('#next');
    next.hidden = options.next === null;
    next.textContent = options.next ?? '';
    $('#again').classList.toggle('primary', options.next === null);
    this.show('result');
    (options.next === null ? $('#again') : next).focus({ preventScroll: true });
  }
}
