import { CITIES, type City } from './cities';
import type { Judgement, Ride } from './rules';
import { clearsNeeded } from './progress';
import type { Save } from './save';

export type Screen = 'loading' | 'title' | 'riding' | 'finale' | 'result' | 'paused';

/** Tower outlines, 60 wide and 200 tall, base at y = 200. */
const OUTLINES: Record<City['landmark'], string> = {
  empire: 'M2 200V176H10V160H16V72H21V56H24V48H27V36H29V4H31V36H33V48H36V56H39V72H44V160H50V176H58V200Z',
  cityhall: 'M18 200L20 46H18V42H22V26H20V23H25L28 14H29V4H31V14H32L35 23H40V26H38V42H42V46H40L42 200Z',
  karla: 'M12 200V122Q14 104 20 92T18 66V4H42V66Q40 80 46 94T48 122V200Z',
  shard: 'M6 200L26 20L28 26L30 4L32 16L34 12L54 200Z',
  fernseh: 'M18 200L25 176L27.5 98A10.5 10.5 0 0 1 24 78A10.5 10.5 0 0 1 28 73V60H29V4H31V60H32V73A10.5 10.5 0 0 1 36 78A10.5 10.5 0 0 1 32.500 98L35 176L42 200Z',
  pearl: 'M4 200L22 172A12 12 0 0 1 22 148H23V94A11 11 0 0 1 26 73V58A4 4 0 0 1 28 51V32H29V4H31V32H32V51A4 4 0 0 1 34 58V73A11 11 0 0 1 37 94V148H38A12 12 0 0 1 38 172L56 200H48L36 176V200H24V176L12 200Z',
  eiffel: 'M2 200Q18 168 22 132H20V126H23Q27 90 28 38H26V32H29V4H31V32H34V38H32Q33 90 37 126H40V132H38Q42 168 58 200H45Q42 176 30 174Q18 176 15 200Z',
  tokyo: 'M4 200Q20 160 24 114H20V104H25L27 52H25V46H28L29 4H31L32 46H35V52H33L35 104H40V114H36Q40 160 56 200H44Q38 172 30 170Q22 172 16 200Z',
  burj: 'M8 200V172H12V146H16V122H19V98H22V76H25V54H27V36H29V4H31V36H33V60H35V84H38V108H41V134H45V158H49V182H53V200Z',
};

const SHOE = `<svg viewBox="0 0 34 24"><path class="red" fill="#e02f33" stroke="#fffaf0" stroke-width="1.6" stroke-linejoin="round" d="M3 5Q9 8 13 4L20 11Q31 12 31 17H3Z"/><path d="M3 19H31" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/></svg>`;
const BALLOON = `<svg viewBox="0 0 20 28"><path d="M10 2a8 8.500 0 0 1 2.200 16.600L14 22H6l1.800-3.400A8 8.500 0 0 1 10 2Z" fill="#ff3b3b" stroke="#fffaf0" stroke-width="1.500" stroke-linejoin="round"/></svg>`;
const STAR = '<path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3 1.7 9.3l7.2-.9z"/>';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const ARC = 118;
const cuePoint = (t: number): [number, number] => [160 + ARC * t, 66 - 46 * t * t];
const cueArc = (from: number, to: number) => {
  const points = Array.from({ length: 13 }, (_, i) => cuePoint(from + ((to - from) * i) / 12).map((n) => n.toFixed(1)).join(' '));
  return `M${points.join('L')}`;
};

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
    const metric = save.metric;
    const { height } = this.city;
    $('#city-tower').textContent = `${this.city.tower}, ${metric ? `${Math.round(height)} m` : `${Math.round(height * 3.28084).toLocaleString('en-US')} ft`}`;
    const list = $('#cities');
    list.replaceChildren(
      ...CITIES.map((city, i) => {
        const button = document.createElement('button');
        const best = save.best[city.id];
        const needed = clearsNeeded(save.best, i);
        button.disabled = needed > 0;
        if (city === this.city) button.setAttribute('aria-current', 'true');
        const note = document.createElement('small');
        note.textContent = best ? `${'★'.repeat(best.stars)}${'☆'.repeat(3 - best.stars)}` : needed ? `Clear ${needed} more` : 'New';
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
    verdict.textContent =
      judgement === 'perfect' ? (streak > 1 ? `Perfect ×${streak}` : 'Perfect') : judgement === 'good' ? (offset < 0 ? 'A bit early' : 'A bit late') : 'Missed';
    verdict.className = judgement;
    void verdict.offsetWidth; // Restarts the animation when two verdicts follow closely.
    verdict.classList.add('pop');
  }

  shoes(left: number): void {
    document.querySelectorAll('#shoes svg').forEach((shoe, i) => shoe.classList.toggle('off', i >= left));
  }

  update(ride: Ride, amplitude: number, metric: boolean): void {
    const { height } = ride;
    const metres = height * this.city.height + 0.95;
    $('#height').textContent = Math.round(metric ? metres : metres * 3.28084).toLocaleString('en-US');
    $('#height-unit').textContent = metric ? 'm' : 'ft';
    const pace = Math.abs(ride.speed) * this.city.height;
    $('#speed').textContent = metric
      ? `${Math.round(pace * 3.6).toLocaleString('en-US')} km/h`
      : `${Math.round(pace * 2.23694).toLocaleString('en-US')} mph`;

    const low = Math.min(1, height);
    const high = Math.max(0, height - 1);
    const inset = (share: number) => `inset(${((1 - share) * 100).toFixed(2)}% 0 0 0)`;
    $<SVGPathElement>('#tower-low .fill').style.clipPath = inset(low);
    $<SVGPathElement>('#tower-high .fill').style.clipPath = inset(high);
    this.gauge.classList.toggle('above', ride.maxHeight > 0.98);
    this.reading.style.bottom = `${(height / 2) * 94}%`;

    const [x, y] = cuePoint(Math.max(-1, Math.min(1, ride.angle / Math.max(amplitude, 0.05))));
    this.cueDot.setAttribute('cx', x.toFixed(1));
    this.cueDot.setAttribute('cy', y.toFixed(1));
    const push = ride.shouldHold;
    this.cue.classList.toggle('push', push);
    this.cue.classList.toggle('right', push === ride.held);
    const word = push ? 'Hold' : 'Let go';
    if (this.cueWord.textContent !== word) this.cueWord.textContent = word;
  }

  result(options: { title: string; line: string; stars: number; stats: [string, string][]; next: string | null }): void {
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
