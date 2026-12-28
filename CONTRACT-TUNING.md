# Tuning (extends CONTRACT*.md)

`src/cars/tuning.js` is the single source: option lists with Mongolian names (LOOKS, COLOURS, UPGRADES), STOCK, cleanTune(), tunedSpec(id, tune), effects(). A **tune** is flat: `{ finish, stripes, spoiler, height, tint, engine, tyres, weight, gearbox }` as option numbers (0 = as built) plus `rims`, `glow` as '#rrggbb' or null. Body colour stays a separate hex (`color`), now any colour.

## Visual (src/cars/carVisual.js)
- `createCarVisual(id, { color, detail, tune })`, `visual.setTune(tune)` applies everything live (garage preview), works for both 'high' and 'race' detail and never affects other instances of the same car.
- finish: 0 current metallic clearcoat, 1 matte, 2 pearl (soft colour shift), 3 chrome (tinted mirror). stripes: 1 twin centre stripes over bonnet, roof, boot; 2 lower side stripes; contrast colour chosen from the body colour. spoiler: 0 none added, 1 low lip on the boot edge, 2 sports wing, 3 tall GT wing on struts; built in code, fitted to every one of the cars (position measured from the model, painted/carbon). height: 0 stock, 1 -25 mm, 2 -45 mm, 3 +50 mm: only the body moves, wheels stay on the road. tint: side/rear/front glass darker, still see-through from the cockpit. rims: recolours the rim only (not tyres, discs, calipers, nuts); null = as built. glow: underglow light on the road around the car, visible at night and in the garage, cheap (no real-time light per car; a glowing decal is fine), pulse-free.

## UI (src/ui)
- Garage: a «Тоноглох» button opens a tuning panel over the garage while the car stays visible. Two groups: Гадна (body colour incl. a free colour picker, finish, stripes, rims, spoiler, height, tint, glow) and Хүчин чадал (engine, tyres, weight, gearbox) with the four spec bars updating live from tunedSpec(). «Үйлдвэрийн байдалд буцаах» resets, a close button and Esc return.
- `showGarage(settings)` gains `tune` (current car) and `color` may be any hex. Event `'tune'(tune)` with the complete new tune after each change; `'selectColor'(hex)` as before. main.js answers `selectCar` by calling `ui.setBuild({ color, tune })` with that car's saved build; the UI must show those values (bars, swatches, custom colour).
- In the lobby and in the lists a tuned car is marked with its upgrade level: sum of the four upgrade numbers, shown as `+N` when above 0 (players[].tune).
