# Credits: Ulaanbaatar map

Streets, building footprints, heights, parks, trees, crossings, traffic lights, bus stops, shops (kind only), car parks, fences and monuments: © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright. The derived data in `src/world/themes/ulaanbaatar/map.json` and the points of the `ulaanbaatar` track in `src/track/trackData.js` are under the same licence.

Overpass queries (December 2026), the two inputs of `src/world/themes/ulaanbaatar/bake.mjs`:

```
[out:json][timeout:120];
(way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](47.900,106.855,47.932,106.980);
way["building"](47.9085,106.866,47.9265,106.970);
way["leisure"~"^(park|garden)$"](47.9085,106.866,47.9265,106.970);
relation["building"](47.9085,106.866,47.9265,106.970);
);
out body geom;
```

```
[out:json][timeout:120][bbox:47.9085,106.866,47.9265,106.970];
(
way["highway"~"^(residential|unclassified|service|living_street|pedestrian|footway|path|steps|cycleway)$"];
node["highway"~"^(traffic_signals|crossing|bus_stop|street_lamp)$"];
node["natural"="tree"]; way["natural"~"^(tree_row|water|wood|scrub)$"];
way["waterway"]; way["landuse"]; way["amenity"="parking"]; way["leisure"]; way["barrier"]; way["bridge"]["highway"];
node["shop"]; node["amenity"]; node["tourism"]; node["historic"]; node["office"];
way["historic"]; way["man_made"]; node["man_made"]; way["place"="square"]; way["building:part"];
);
out body geom;
```

Elevation of the road, the city and the mountains (`public/textures/ulaanbaatar/relief.bin`, elevations of the track points): Terrain Tiles on AWS Open Data, https://registry.opendata.aws/terrain-tiles/, zoom 12, x 3262 to 3266, y 1423 to 1428 (`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/<x>/<y>.png`), smoothed by `src/world/themes/ulaanbaatar/relief.mjs`. The attribution for the sources of the tiles is at https://github.com/tilezen/joerd/blob/master/docs/attribution.md.

Traffic (`public/models/traffic.glb`): simplified by `tools/build-traffic.mjs` from the Prius, Crown, IS 300, Land Cruiser 200 and 300 of the game; authors and licences are in `CREDITS.md`. The Land Cruiser 300 part stays under CC BY-NC-SA 4.0: no commercial use, share alike. The bus is made in code.

The evening sky and its light are those of the steppe map (`CREDITS-steppe.md`).

The road is wider than Peace Avenue, and buildings without a height in the data have an assumed one. Facades, colours, shop signs, advertisements, people and traffic are invented; no names of real shops are used. Ground and plant textures are shared with the other maps (see `CREDITS.md` and `CREDITS-city.md`).
