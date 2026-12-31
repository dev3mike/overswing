# How it works

## The files

| Part | Files in `src` |
|---|---|
| Game flow, input and frames | `main.ts` |
| Rules, with no graphics | `rules.ts`, `progress.ts` |
| City data | `cities.ts` |
| Building a city | `world.ts`, `ground.ts`, `facade.ts`, `landmarks.ts`, `plants.ts`, `flyers.ts` |
| Sky, haze and weather | `atmosphere.ts`, `weather.ts` |
| The rider | `rider.ts`, `confetti.ts` |
| Cameras and drawing | `view.ts`, `pipeline.ts` |
| Text and buttons over the view | `hud.ts`, `icons.ts`, `style.css` |
| Sound and music | `sound.ts` |

## The swing

The rules are a pendulum stepped 120 times a second. Leaning back pushes the swing forward and tucking pushes it back, so holding on the way forward and letting go on the way back adds height. Mashing or just holding adds nothing.

Angles and seconds are all the rules know, so they fit any chain length and run without graphics. The tests use bots with different reaction times to prove that good timing goes over the top and bad timing does not.

## Centimetres and kilometres together

Shoelaces and a skyline do not fit in one depth range without flickering. The city and the rider are drawn separately, by two cameras in the same place, each with its own range.

## Blurred world, sharp body

Motion blur is worked out for each pixel of the city from its depth and how the camera moved since the last frame. The rider is drawn on top afterwards and stays sharp.

## Thousands of buildings

All buildings are one box drawn many times. A shader paints the windows, roofs and neon signs from the size of each box and one random number. The random numbers come from a seed, so a city is the same on every visit.

## The sky

Clouds are slow to draw, so the whole sky is painted once into a texture while the city loads. The same texture lights the scene and gives the haze its colour, which is why far buildings melt into the horizon.

## Birds and helicopters

They should pass just as the rider hangs still. At the bottom of each swing the rules forecast where and when it will stop, and the flight is timed to meet it. A helicopter also works out where the balloons block the view and flies around them.

## Music

Everything is made with Web Audio from oscillators and one loop of noise. Instruments join in as the swing goes higher.

## Frame rate

The resolution drops a little when frames keep running long. Phones start with smaller textures and fewer trees and cars.
