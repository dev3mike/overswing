# Overswing

A giant swing in the middle of a city, in your browser. The chain is as long as the city's tallest tower. Pump it higher every pass until you go right over the top, and try to keep your shoes on.

**[Play it](https://overswing.masoudb.com)** on a computer or a phone.

![A giant swing in New York, with red sneakers pointing at the Empire State Building](public/og.jpg)

## How to play

There is one button: space, mouse or touch.

- **Hold** while you swing forward, **let go** while you swing back.
- Change over right at the turn. Perfect timing builds a streak, and a streak makes every push stronger.
- Miss a turn high up and you lose a shoe. Miss one barefoot and the ride is over.

There are nine cities: New York, Stockholm, Gothenburg, Paris, London, Berlin, Tokyo, Shanghai and Dubai. Each one you clear opens another.

If fast motion makes you queasy, turn on **Comfort** in the corner. It removes the blur, the shake and the widening view.

## Run it

You need Node 22 or newer and [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm dev
```

| Command | What it does |
|---|---|
| `pnpm test` | Plays full rides with bots, without graphics |
| `pnpm build` | Checks types and writes static files to `dist` |
| `docker build -t overswing .` | Packs the build with nginx, on port 80 |

## How it is made

TypeScript and [Three.js](https://threejs.org), with no server and no framework. There are no models, textures or sound files: the cities, the rider and the music are all made in code. [How it works](docs/how-it-works.md) explains the interesting parts.

Want to add your own city? See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Made by [Masoud Banimahd](https://masoudb.com). The idea comes from [this animated clip](https://www.instagram.com/reel/DhlFGobwtf9/); all code, models, text and sound here are original. The typeface is [Barlow Condensed](https://github.com/jpt/barlow), under the SIL Open Font License.

[MIT licence](LICENSE)
