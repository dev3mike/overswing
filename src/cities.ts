import type { Difficulty } from './rules';

type Rgb = [number, number, number];

export interface City {
  id: string;
  name: string;
  tower: string;
  landmark: 'empire' | 'eiffel' | 'tokyo' | 'burj';
  /** Tower height in metres, which is also the chain length. */
  height: number;
  /** Seconds for the third star. */
  par: number;
  difficulty: Difficulty;
  /** Compass angle from straight ahead (positive to the right) and height, in degrees. */
  sun: { azimuth: number; elevation: number; lightElevation: number; color: string; intensity: number };
  sky: {
    zenith: Rgb;
    middle: Rgb;
    haze: Rgb;
    glow: Rgb;
    cloudLit: Rgb;
    cloudShade: Rgb;
    cloudCover: number;
    night: boolean;
    mountain: boolean;
  };
  /** Share of light lost per metre at ground level, and how fast haze thins with height. */
  haze: { density: number; falloff: number };
  ambient: number;
  exposure: number;
  blocks: { x: number; z: number; road: number; lots: [number, number] };
  buildings: {
    colors: string[];
    low: number;
    high: number;
    tallShare: number;
    tallest: number;
    setbacks: boolean;
    floor: number;
    bay: number;
    window: [number, number];
    glass: string;
    lit: number;
    roofs: string[];
  };
  ground: { road: string; pavement: string; park: string; path: string };
  trees: { count: number; color: string; palms: boolean };
  music: { bpm: number; root: number; scale: number[] };
  lines: { start: string; early: string; half: string; tower: string; over: string };
}

export const CITIES: City[] = [
  {
    id: 'new-york',
    name: 'New York',
    tower: 'Empire State Building',
    landmark: 'empire',
    height: 443.2,
    par: 50,
    difficulty: { perfect: 0.32, good: 0.62 },
    sun: { azimuth: 17, elevation: 11, lightElevation: 24, color: '#ffc27a', intensity: 4.2 },
    sky: {
      zenith: [0.09, 0.22, 0.52],
      middle: [0.36, 0.48, 0.68],
      haze: [0.74, 0.5, 0.33],
      glow: [1.7, 0.95, 0.38],
      cloudLit: [1.75, 1.02, 0.66],
      cloudShade: [0.4, 0.34, 0.46],
      cloudCover: 0.52,
      night: false,
      mountain: false,
    },
    haze: { density: 0.00027, falloff: 420 },
    ambient: 0.75,
    exposure: 0.92,
    blocks: { x: 150, z: 82, road: 20, lots: [4, 2] },
    buildings: {
      colors: ['#a88f78', '#8d6f5b', '#c2ae95', '#746a66', '#9c8672', '#5d6672', '#b59a7c'],
      low: 18,
      high: 85,
      tallShare: 0.12,
      tallest: 240,
      setbacks: true,
      floor: 3.8,
      bay: 3.2,
      window: [0.52, 0.6],
      glass: '#27323f',
      lit: 0.1,
      roofs: ['#6d6660', '#8b8278', '#57534f', '#9a9084'],
    },
    ground: { road: '#3b3a3c', pavement: '#8d857b', park: '#4d5f2a', path: '#c3a27c' },
    trees: { count: 1500, color: '#56702c', palms: false },
    music: { bpm: 124, root: 45, scale: [0, 3, 5, 7, 10] },
    lines: {
      start: 'Welcome to the\nEmpire State swing.',
      early: 'The chain is as long\nas the building is tall.',
      half: 'This ride has\nno brakes.',
      tower: 'You are now above\nthe Empire State.',
      over: 'New York is\nupside down.',
    },
  },
  {
    id: 'paris',
    name: 'Paris',
    tower: 'Eiffel Tower',
    landmark: 'eiffel',
    height: 330,
    par: 48,
    difficulty: { perfect: 0.28, good: 0.56 },
    sun: { azimuth: -24, elevation: 7, lightElevation: 20, color: '#ff9f86', intensity: 3.6 },
    sky: {
      zenith: [0.13, 0.16, 0.42],
      middle: [0.52, 0.36, 0.56],
      haze: [0.86, 0.52, 0.5],
      glow: [1.6, 0.62, 0.34],
      cloudLit: [1.5, 0.66, 0.58],
      cloudShade: [0.36, 0.28, 0.46],
      cloudCover: 0.47,
      night: false,
      mountain: false,
    },
    haze: { density: 0.00025, falloff: 380 },
    ambient: 0.85,
    exposure: 0.92,
    blocks: { x: 118, z: 96, road: 18, lots: [3, 3] },
    buildings: {
      colors: ['#d9c8ab', '#cfbd9e', '#e2d4bb', '#c7b293', '#d6c3a8'],
      low: 19,
      high: 26,
      tallShare: 0,
      tallest: 30,
      setbacks: false,
      floor: 3.4,
      bay: 2.6,
      window: [0.42, 0.66],
      glass: '#39404c',
      lit: 0.22,
      roofs: ['#6a7480', '#75808c', '#5c6570', '#7f8792'],
    },
    ground: { road: '#55504f', pavement: '#a99c8d', park: '#56702f', path: '#d8bd9a' },
    trees: { count: 1700, color: '#4f7032', palms: false },
    music: { bpm: 126, root: 48, scale: [0, 2, 4, 7, 9] },
    lines: {
      start: 'Bienvenue to the\nEiffel swing.',
      early: 'Please keep your baguette\ninside the ride.',
      half: 'The view is included.\nThe seat belt was extra.',
      tower: 'You are now above\nthe Eiffel Tower.',
      over: 'Paris is\nupside down.',
    },
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    tower: 'Tokyo Tower',
    landmark: 'tokyo',
    height: 333,
    par: 46,
    difficulty: { perfect: 0.24, good: 0.5 },
    sun: { azimuth: 28, elevation: 32, lightElevation: 42, color: '#9db8ff', intensity: 0.9 },
    sky: {
      zenith: [0.008, 0.013, 0.045],
      middle: [0.025, 0.03, 0.095],
      haze: [0.12, 0.07, 0.16],
      glow: [0.1, 0.12, 0.2],
      cloudLit: [0.16, 0.15, 0.27],
      cloudShade: [0.035, 0.03, 0.07],
      cloudCover: 0.42,
      night: true,
      mountain: true,
    },
    haze: { density: 0.00023, falloff: 340 },
    ambient: 1.5,
    exposure: 1.6,
    blocks: { x: 92, z: 70, road: 14, lots: [4, 3] },
    buildings: {
      colors: ['#565d70', '#6b6a78', '#464c60', '#7a7480', '#3e4658'],
      low: 12,
      high: 55,
      tallShare: 0.09,
      tallest: 170,
      setbacks: false,
      floor: 3.5,
      bay: 2.8,
      window: [0.66, 0.56],
      glass: '#10141f',
      lit: 0.46,
      roofs: ['#2f3340', '#3a3d49', '#262a36', '#444652'],
    },
    ground: { road: '#23242c', pavement: '#45454f', park: '#1f3226', path: '#6b6470' },
    trees: { count: 1300, color: '#e58fae', palms: false },
    music: { bpm: 132, root: 41, scale: [0, 2, 3, 7, 8] },
    lines: {
      start: 'Welcome to the\nTokyo Tower swing.',
      early: 'This ride departs\nexactly on time.',
      half: 'Please do not wave\nat the office workers.',
      tower: 'You are now above\nTokyo Tower.',
      over: 'Tokyo is\nupside down.',
    },
  },
  {
    id: 'dubai',
    name: 'Dubai',
    tower: 'Burj Khalifa',
    landmark: 'burj',
    height: 828,
    par: 44,
    difficulty: { perfect: 0.2, good: 0.44 },
    sun: { azimuth: -32, elevation: 24, lightElevation: 34, color: '#fff0d2', intensity: 4.6 },
    sky: {
      zenith: [0.1, 0.3, 0.62],
      middle: [0.38, 0.58, 0.76],
      haze: [0.88, 0.76, 0.6],
      glow: [0.9, 0.72, 0.44],
      cloudLit: [1.25, 1.12, 0.98],
      cloudShade: [0.58, 0.6, 0.66],
      cloudCover: 0.3,
      night: false,
      mountain: false,
    },
    haze: { density: 0.0002, falloff: 520 },
    ambient: 0.8,
    exposure: 0.78,
    blocks: { x: 170, z: 150, road: 34, lots: [2, 2] },
    buildings: {
      colors: ['#d8c6a6', '#c9b491', '#8fa7b5', '#e4d8c2', '#7893a3', '#b8a88c'],
      low: 14,
      high: 90,
      tallShare: 0.17,
      tallest: 330,
      setbacks: true,
      floor: 4,
      bay: 3.6,
      window: [0.76, 0.66],
      glass: '#3d5f72',
      lit: 0,
      roofs: ['#cbbd9f', '#b9ab8f', '#d8cbb0', '#a89c86'],
    },
    ground: { road: '#6b645b', pavement: '#cdb68e', park: '#7c8a4a', path: '#dcc39a' },
    trees: { count: 900, color: '#5f7d3a', palms: true },
    music: { bpm: 128, root: 43, scale: [0, 1, 4, 5, 7] },
    lines: {
      start: 'Welcome to the\nBurj Khalifa swing.',
      early: 'Twice the chain.\nSame number of brakes.',
      half: 'Your lunch is still\nin the lobby.',
      tower: 'You are now above\nthe tallest building on Earth.',
      over: 'Dubai is\nupside down.',
    },
  },
];
