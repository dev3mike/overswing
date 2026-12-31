import type { Difficulty } from './rules';

/** Linear light, so values above 1 are brighter than white paper. */
type Rgb = [number, number, number];

export type Landmark = 'empire' | 'cityhall' | 'karla' | 'eiffel' | 'shard' | 'fernseh' | 'tokyo' | 'pearl' | 'burj';

/** Height of the seat above the path at the bottom of the swing, in metres. */
export const SEAT_HEIGHT = 0.95;

/** Everything that makes a city its own place. Lengths are in metres and angles in degrees. */
export interface City {
  id: string;
  name: string;
  tower: string;
  landmark: Landmark;
  /** Height of the tower, which is also the length of the chain. */
  height: number;
  /** Seconds for the third star. */
  par: number;
  difficulty: Difficulty;
  /**
   * `azimuth` is 0 straight ahead and positive to the right. The light can come from
   * higher up than the sun is drawn, so a low sun does not leave the streets in shadow.
   */
  sun: { azimuth: number; elevation: number; lightElevation: number; color: string; intensity: number };
  sky: {
    zenith: Rgb;
    middle: Rgb;
    /** Colour of far-away air, and what the sun adds to it. */
    haze: Rgb;
    glow: Rgb;
    cloudLit: Rgb;
    cloudShade: Rgb;
    /** 0 to 1. */
    cloudCover: number;
    night: boolean;
    /** Mount Fuji on the horizon. */
    mountain: boolean;
  };
  /** Share of light lost per metre at ground level, and the height over which haze thins out. */
  haze: { density: number; falloff: number };
  /** Strength of the light from the sky. */
  ambient: number;
  exposure: number;
  /** Size of a block with its road, the width of that road, and how many buildings stand across and along it. */
  blocks: { x: number; z: number; road: number; lots: [number, number] };
  buildings: {
    colors: string[];
    /** Most buildings are between `low` and `high`. A `tallShare` of them reach up to `tallest`. */
    low: number;
    high: number;
    tallShare: number;
    tallest: number;
    /** Tall buildings get narrower in steps. */
    setbacks: boolean;
    /** Height of a floor and width of a window bay, and the share of each that is glass. */
    floor: number;
    bay: number;
    window: [number, number];
    glass: string;
    /** Share of windows with a light on. */
    lit: number;
    /** Three roof colours, then one for what stands on the roofs. */
    roofs: [string, string, string, string];
    /** Blocks are rings of houses around a yard. */
    courtyard?: boolean;
    /** Height of a roof-coloured top floor. */
    mansard?: number;
    waterTanks?: boolean;
  };
  ground: { road: string; pavement: string; park: string; path: string };
  trees: { count: number; color: string; kind: 'leafy' | 'palm' | 'spruce' };
  birds: { color: string; tips: string };
  weather?: 'rain' | 'snow';
  /** A river or harbour along one side of the city: -1 left, 1 right, and its near and far shore. */
  water?: { side: -1 | 1; from: number; to: number; color: string };
  /** `root` is a MIDI note and `scale` the semitones above it that the tune may use. */
  music: { bpm: number; root: number; scale: number[] };
  /** What the ride operator says at the start, on the way up, level with the tower and over the top. */
  lines: { start: string; early: string; half: string; tower: string; over: string };
}

/** In the order they open. Timing gets no easier from one to the next. */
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
      waterTanks: true,
    },
    ground: { road: '#3b3a3c', pavement: '#8d857b', park: '#4d5f2a', path: '#c3a27c' },
    trees: { count: 1500, color: '#56702c', kind: 'leafy' },
    birds: { color: '#8f97a3', tips: '#4b515c' },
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
    id: 'stockholm',
    name: 'Stockholm',
    tower: 'City Hall',
    landmark: 'cityhall',
    height: 106,
    par: 50,
    difficulty: { perfect: 0.31, good: 0.61 },
    sun: { azimuth: 26, elevation: 7, lightElevation: 19, color: '#ffc9a0', intensity: 3.6 },
    sky: {
      zenith: [0.13, 0.25, 0.5],
      middle: [0.45, 0.5, 0.68],
      haze: [0.72, 0.62, 0.64],
      glow: [1.5, 0.78, 0.42],
      cloudLit: [1.45, 0.92, 0.8],
      cloudShade: [0.42, 0.42, 0.56],
      cloudCover: 0.5,
      night: false,
      mountain: false,
    },
    haze: { density: 0.00032, falloff: 300 },
    ambient: 1.2,
    exposure: 1.02,
    blocks: { x: 104, z: 84, road: 15, lots: [3, 3] },
    buildings: {
      colors: ['#d9a24e', '#c9773f', '#e0bd7a', '#b8553a', '#d8c5a0', '#c98d5a'],
      low: 15,
      high: 25,
      tallShare: 0,
      tallest: 30,
      setbacks: false,
      floor: 3.4,
      bay: 2.8,
      window: [0.4, 0.58],
      glass: '#333b49',
      lit: 0.32,
      roofs: ['#e4e9f0', '#d3dae4', '#eef1f5', '#c9d0da'],
      courtyard: true,
      mansard: 4,
    },
    ground: { road: '#6d6f76', pavement: '#c3c8d0', park: '#d5dbe4', path: '#b3aaa2' },
    trees: { count: 1300, color: '#5d7a68', kind: 'spruce' },
    weather: 'snow',
    water: { side: -1, from: 250, to: 900, color: '#2d4a5e' },
    birds: { color: '#f4f4f0', tips: '#3a3d42' },
    music: { bpm: 122, root: 45, scale: [0, 2, 4, 7, 9] },
    lines: {
      start: 'Welcome to the\nCity Hall swing.',
      early: 'Please leave an empty seat\nbetween you and the next rider.',
      half: 'Fika will be served\nafter the ride.',
      tower: 'You are now above\nthe three crowns.',
      over: 'Stockholm is\nupside down.',
    },
  },
  {
    id: 'gothenburg',
    name: 'Gothenburg',
    tower: 'Karlatornet',
    landmark: 'karla',
    height: 246,
    par: 49,
    difficulty: { perfect: 0.3, good: 0.59 },
    sun: { azimuth: -20, elevation: 18, lightElevation: 40, color: '#dfe8f2', intensity: 1.5 },
    sky: {
      zenith: [0.3, 0.36, 0.44],
      middle: [0.42, 0.48, 0.55],
      haze: [0.52, 0.57, 0.62],
      glow: [0.34, 0.33, 0.28],
      cloudLit: [0.92, 0.96, 1.0],
      cloudShade: [0.24, 0.28, 0.35],
      cloudCover: 0.74,
      night: false,
      mountain: false,
    },
    haze: { density: 0.00055, falloff: 330 },
    ambient: 1.15,
    exposure: 1.0,
    blocks: { x: 122, z: 90, road: 18, lots: [3, 2] },
    buildings: {
      colors: ['#9c4f3a', '#b56a4a', '#c9b089', '#8a4434', '#7f8a92', '#d0c2a4'],
      low: 13,
      high: 38,
      tallShare: 0.05,
      tallest: 90,
      setbacks: false,
      floor: 3.3,
      bay: 2.9,
      window: [0.48, 0.56],
      glass: '#2c3944',
      lit: 0.36,
      roofs: ['#54504f', '#7d4437', '#3f4549', '#6b6f72'],
    },
    ground: { road: '#33373c', pavement: '#6d7176', park: '#3f6136', path: '#85807a' },
    trees: { count: 1500, color: '#4c7a36', kind: 'leafy' },
    weather: 'rain',
    water: { side: -1, from: 190, to: 760, color: '#34505a' },
    birds: { color: '#f4f4f0', tips: '#3a3d42' },
    music: { bpm: 127, root: 43, scale: [0, 3, 5, 7, 10] },
    lines: {
      start: 'Welcome to the\nKarlatornet swing.',
      early: 'It is only raining\na little.',
      half: 'The next tram is delayed.\nYou are not.',
      tower: 'You are now above the tallest\ntower in the Nordics.',
      over: 'Gothenburg is\nupside down.',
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
      courtyard: true,
      mansard: 5.5,
    },
    ground: { road: '#55504f', pavement: '#a99c8d', park: '#56702f', path: '#d8bd9a' },
    trees: { count: 1700, color: '#4f7032', kind: 'leafy' },
    birds: { color: '#e9e6df', tips: '#a9a49a' },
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
    id: 'london',
    name: 'London',
    tower: 'The Shard',
    landmark: 'shard',
    height: 310,
    par: 47,
    difficulty: { perfect: 0.27, good: 0.54 },
    sun: { azimuth: 24, elevation: 13, lightElevation: 27, color: '#ffe3bd', intensity: 3.4 },
    sky: {
      zenith: [0.2, 0.33, 0.55],
      middle: [0.46, 0.55, 0.67],
      haze: [0.7, 0.69, 0.68],
      glow: [1.0, 0.76, 0.48],
      cloudLit: [1.3, 1.16, 1.02],
      cloudShade: [0.32, 0.36, 0.44],
      cloudCover: 0.62,
      night: false,
      mountain: false,
    },
    haze: { density: 0.00036, falloff: 380 },
    ambient: 0.85,
    exposure: 0.88,
    blocks: { x: 110, z: 74, road: 14, lots: [4, 2] },
    buildings: {
      colors: ['#8f5a42', '#a87355', '#c7b391', '#7a4a3a', '#d6cbb4', '#6f7c88'],
      low: 11,
      high: 34,
      tallShare: 0.08,
      tallest: 190,
      setbacks: false,
      floor: 3.5,
      bay: 2.8,
      window: [0.44, 0.6],
      glass: '#2f3b48',
      lit: 0.16,
      roofs: ['#5a5653', '#6e5a4d', '#474a4e', '#7b7772'],
    },
    ground: { road: '#404145', pavement: '#96908a', park: '#4b7a34', path: '#b9a98f' },
    trees: { count: 1600, color: '#4d7d34', kind: 'leafy' },
    water: { side: 1, from: 230, to: 470, color: '#4e5a4c' },
    birds: { color: '#2b2d33', tips: '#15161a' },
    music: { bpm: 128, root: 40, scale: [0, 3, 5, 6, 7, 10] },
    lines: {
      start: 'Welcome to the\nShard swing.',
      early: 'Mind the gap between\nthe seat and the city.',
      half: 'We apologise for\nany screaming.',
      tower: 'You are now above\nThe Shard.',
      over: 'London is\nupside down.',
    },
  },
  {
    id: 'berlin',
    name: 'Berlin',
    tower: 'Fernsehturm',
    landmark: 'fernseh',
    height: 368,
    par: 47,
    difficulty: { perfect: 0.25, good: 0.52 },
    sun: { azimuth: -16, elevation: 12, lightElevation: 26, color: '#ffcf86', intensity: 4.2 },
    sky: {
      zenith: [0.07, 0.26, 0.56],
      middle: [0.36, 0.55, 0.72],
      haze: [0.76, 0.64, 0.48],
      glow: [1.35, 0.88, 0.36],
      cloudLit: [1.5, 1.14, 0.82],
      cloudShade: [0.44, 0.42, 0.48],
      cloudCover: 0.38,
      night: false,
      mountain: false,
    },
    haze: { density: 0.00027, falloff: 400 },
    ambient: 0.78,
    exposure: 0.88,
    blocks: { x: 132, z: 104, road: 24, lots: [3, 3] },
    buildings: {
      colors: ['#d5c9ad', '#c2a988', '#b9b4aa', '#d8b98c', '#a9a59e', '#c98f6c'],
      low: 17,
      high: 30,
      tallShare: 0.07,
      tallest: 100,
      setbacks: false,
      floor: 3.4,
      bay: 3,
      window: [0.54, 0.54],
      glass: '#34404b',
      lit: 0.08,
      roofs: ['#8c4d38', '#77706a', '#a05a40', '#8d8780'],
      courtyard: true,
    },
    ground: { road: '#4a494a', pavement: '#a39a8c', park: '#7c7432', path: '#c9ab7c' },
    trees: { count: 1600, color: '#d0802a', kind: 'leafy' },
    birds: { color: '#2b2d33', tips: '#15161a' },
    music: { bpm: 134, root: 38, scale: [0, 1, 3, 7, 8] },
    lines: {
      start: 'Welcome to the\nFernsehturm swing.',
      early: 'The club is closed.\nThis is better.',
      half: 'Please swing only\nwhen the light is green.',
      tower: 'You are now above\nthe Fernsehturm.',
      over: 'Berlin is\nupside down.',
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
    trees: { count: 1300, color: '#e58fae', kind: 'leafy' },
    birds: { color: '#f1ede4', tips: '#d23b3b' },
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
    id: 'shanghai',
    name: 'Shanghai',
    tower: 'Oriental Pearl Tower',
    landmark: 'pearl',
    height: 468,
    par: 45,
    difficulty: { perfect: 0.22, good: 0.47 },
    sun: { azimuth: -30, elevation: 30, lightElevation: 42, color: '#efe6ff', intensity: 1.7 },
    sky: {
      zenith: [0.012, 0.014, 0.06],
      middle: [0.05, 0.035, 0.13],
      haze: [0.2, 0.07, 0.24],
      glow: [0.2, 0.1, 0.28],
      cloudLit: [0.3, 0.16, 0.36],
      cloudShade: [0.05, 0.03, 0.1],
      cloudCover: 0.5,
      night: true,
      mountain: false,
    },
    haze: { density: 0.00024, falloff: 420 },
    ambient: 0.7,
    exposure: 1.55,
    blocks: { x: 140, z: 104, road: 24, lots: [3, 2] },
    buildings: {
      colors: ['#4d5a74', '#5d5878', '#3f4d63', '#6c6484', '#38445c'],
      low: 20,
      high: 90,
      tallShare: 0.2,
      tallest: 300,
      setbacks: true,
      floor: 3.8,
      bay: 3.2,
      window: [0.72, 0.5],
      glass: '#0f1422',
      lit: 0.42,
      roofs: ['#2c3044', '#383a50', '#242839', '#40425a'],
    },
    ground: { road: '#23232e', pavement: '#4a4658', park: '#1c3a30', path: '#6a6078' },
    trees: { count: 1200, color: '#3f8f6a', kind: 'leafy' },
    water: { side: -1, from: 260, to: 720, color: '#101a30' },
    birds: { color: '#f1ede4', tips: '#d23b3b' },
    music: { bpm: 130, root: 42, scale: [0, 2, 4, 7, 9] },
    lines: {
      start: 'Welcome to the\nPearl Tower swing.',
      early: 'Your dumplings will be\nready when you land.',
      half: 'The other towers\nare waving.',
      tower: 'You are now above\nthe Pearl.',
      over: 'Shanghai is\nupside down.',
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
    trees: { count: 900, color: '#5f7d3a', kind: 'palm' },
    birds: { color: '#8a6440', tips: '#2e2118' },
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
