# Contributing

Bug reports, fixes and new cities are welcome. For a larger change, please open an issue first so we can agree on the idea.

Before you open a pull request, run `pnpm test` and `pnpm build`. If you changed how something looks, add a picture.

## Add a city

1. **Data:** add a city to `src/cities.ts`. Start from the one closest to yours in light and buildings. Every field is explained at the top of the file.
2. **Tower:** add its name to `Landmark` in `src/cities.ts`, and a function that builds it to `src/landmarks.ts`. Work in metres, with the base at height 0. List it in `LANDMARKS` with the ground it needs.
3. **Gauge:** draw its outline in `src/icons.ts`.

Cities open in the order of the list, and timing may not get easier from one to the next. The tests check this.

## Look at any moment

While `pnpm dev` is running, the browser console has a `game` object:

```js
game.openCity(4);   // go to a city, counted from 0
game.still(3, 0.4); // freeze the swing at an angle and speed
```

Angle 0 is the bottom, positive is forward, and about 3.14 is straight up. Reload to play again.

## Style

- Use plain names and small functions. Comments say why, not what.
- Make shapes, textures and sounds in code, not in files.
- Keep `src/rules.ts` free of graphics, so rides can be tested.
