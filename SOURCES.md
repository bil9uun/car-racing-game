# Car data sources (src/cars/specs.js)

Effective `finalDrive` includes the transfer gear where a car has one. Wheel radii are computed from the tyre sizes.

## Nissan GT-R Nismo (R35)
- Nissan Japan data sheet: dimensions, track, 1740 kg, 600 PS @ 6800, 652 Nm @ 3600-5600, gear ratios, final drive 3.700, tyres 255/40ZRF20 + 285/35ZRF20. https://www3.nissan.co.jp/content/dam/Nissan/jp/vehicles/GT-R/pdf/gt-r_nismo_specification.pdf
- 7100 rpm redline (2020 GT-R listing, not Nismo-specific): https://www.conceptcarz.com/s30393/concepts.aspx
- 0-100 km/h 2.8 s, 315 km/h: https://www.auto-data.net/en/nissan-gt-r-r35-facelift-2016-nismo-3.8-v6-600hp-awd-dct-37518

## Toyota GR Supra 3.0
- Toyota UK technical sheet: 8AT ratios, final drive 3.150, tyres 255/35ZR19 + 275/35ZR19, dimensions, track, 250 km/h (155 mph) electronic limit. https://media.toyota.co.uk/wp-content/uploads/sites/5/pdf/240429-GR-Supra-Tech-Specs.pdf
- That sheet describes the 340 DIN hp European car (0-62 mph in 4.3 s). The game uses the US-market 382 hp (387 PS) version: https://www.cars.com/research/toyota-gr_supra-2021/specs/415275/
- Estimates: 1540 kg, 0-100 km/h 4.1 s, 7000 rpm redline.

## Lamborghini Aventador LP 700-4
- Car and Driver test sheet: all gear ratios, final drive 2.87 x transfer 1.24 = 3.559, 8500 rpm redline, 42.5/57.5 weight split, tyres. https://s3.amazonaws.com/amv-prod-cad-assets/files/2012-lamborghini-aventador-lp700-4-road-test-review-car-and-driver2012-lamborghini-aventador-lp700-4-specs.pdf
- Track 1720/1700 mm: https://www.lambocars.com/aventador-lp700-4-2/
- 1575 kg is taken to be the dry weight; the test car weighed 4085 lb (1853 kg) at the kerb.
- 0-100 km/h 2.9 s and 350 km/h are the project contract's values (the test sheet gives 217 mph as the maker's claim).

## Bugatti Veyron 16.4
- Track 1725/1630 mm, 1890 kg, tyres 265/680 + 365/710: https://cars-data.com/en/bugatti/veyron/2005/16-4--63577/specs
- 6500 rpm redline: https://www.conceptcarz.com/s13415/Bugatti-16/view/eras.aspx?c=181
- Gearing is an ESTIMATE, no official table found. 1st 3.176, 7th 0.795 and final 3.64 x 0.71 = 2.584 come from a forum post (seen as a search excerpt only), which also gives 253 mph at 6250 rpm in 7th and 242 mph at 6600 rpm in 6th; 6th = 0.88 follows from that. Gears 2-5 are unsourced estimates. https://www.gtplanet.net/forum/threads/whats-up-with-the-veyron-supersports-gear-ratios.277909/post-8252528
- 407 km/h is supported by the 253 mph quoted at https://www.netcarshow.com/bugatti/2004-eb_164_veyron/1024x768/wallpaper_07.htm ; 0-100 km/h 2.5 s is the contract's value.

## Toyota Crown Athlete G 3.5 (GRS214)
- Data sheet: all eight gear ratios, final drive 3.133. https://autoprove.net/wp-content/uploads/17904/a5a124d3c271810c15ad8d03fea6c5e2.pdf
- 315 PS @ 6400, 377 Nm @ 4800, 1650 kg, track 1545/1545 mm, dimensions: https://toyota.jp/ucar/catalog/brand-TOYOTA/car-CROWN/201212/10080823/
- ESTIMATES: 0-100 km/h 5.8 s and top speed 245 km/h without the Japanese 180 km/h limiter (no measured figures found); 6600 rpm redline.

## Toyota Supra RZ (JZA80)
- 280 PS (official Japanese rating) @ 5600, 431.5 Nm @ 3600, 1510 kg, tyres 235/45ZR17 + 255/40ZR17: https://221616.com/catalog/toyota/supra/199305_200207/1001011/
- Final drive 3.266, track 1520/1525 mm: https://toyota.jp/ucar/catalog/brand-TOYOTA/car-SUPRA/199408/1000987/
- Getrag V160 ratios (search excerpts of a Wikipedia mirror and a forum): https://clublexus.com/forums/performance-and-maintenance/332968-r154-vs-w58-gear-ratios.html
- ESTIMATES: 0-100 km/h 5.1 s, 250 km/h without the 180 km/h limiter, 6800 rpm redline.

## Nissan Skyline GT-R V-Spec II (BNR34)
- 280 PS (official rating) @ 6800, 392 Nm @ 4400, 1560 kg, track 1480/1490 mm: https://www.nissan-global.com/EN/HERITAGE%5FCOLLECTION/280_skyline_gt-r_v-spec_ii.html
- Tyres 245/40ZR18: https://221616.com/catalog/nissan/skyline/199805_200208/1501419/
- Gear ratios and final drive 3.545 (forum, search excerpt): https://sau.com.au/forums/topic/480711-r34-gearbox-diff-ratios
- ESTIMATES: 0-100 km/h 4.9 s, 250 km/h without the limiter, 8000 rpm redline.

## Mazda RX-7 Spirit R Type A (FD3S)
- 280 PS @ 6500, 314 Nm @ 5000, 1270 kg, tyres 235/45ZR17 + 255/40ZR17: https://221616.com/catalog/mazda/rx7/199710_200304/2502954/
- Track 1460/1460 mm (search excerpt): https://gazoo.com/catalog/maker/MAZDA/RX7/199710/2502954/
- ESTIMATES: all gear ratios and the final drive (no source found), 8000 rpm redline, 250 km/h. 0-100 km/h 5.0 s; published figures range from 5.1 to 6.0 s.

## BMW M4 CSL (G82)
- Dimensions, track 1623/1609 mm, tyres, 551 PS @ 6250, 650 Nm @ 2750: https://www.auto-motor-und-sport.de/test/bmw-m4-csl-im-test-ist-er-ein-echter-csl/technische-daten/
- Gear ratios, final drive 3.154 (search excerpt): https://www.goo-net-exchange.com/catalog/BMW__M4/10144943
- 0-100 km/h 3.7 s, 307 km/h (search excerpt): https://www.press.bmwgroup.com/global/article/detail/T0386533EN/
- 1625 kg: https://www.encycarpedia.com/de/bmw/22-m4-csl-g82-coupe ; 7200 rpm redline is an estimate.

## Porsche 911 GT3 RS (992)
- Track 1630/1582 mm, 1450 kg, 296 km/h in 7th gear, 860 kg of downforce at 285 km/h (search excerpts): https://newsroom.porsche.com/en/2022/products/porsche-911-gt3-rs-world-premiere-29177.html
- Gears: 1st and 2nd are from the 992 GT3 PDK sheet (search excerpt), the others are ESTIMATES. https://media.porsche.com/mediakit/911-gt3-touring-package/specifications/pdk/PAG-992-911GT3-TP-PDK-WLTP-EN.pdf
- ESTIMATE: final drive 4.54 (Porsche only says the RS is geared shorter than the GT3, 4.19). 465 Nm, 3.2 s, 9000 rpm and tyre sizes were not confirmed.

## Ferrari LaFerrari
- 963 PS, 4702 x 1992 mm, wheelbase 2650 mm: https://www.auto-data.net/en/ferrari-laferrari-6.3-v12-963hp-hybrid-dct-22008
- 9250 rpm: https://www.evo.co.uk/ferrari/laferrari/7355/ferrari-laferrari-review-price-and-video
- 41:59 weight split (search excerpt): https://www.pistonheads.com/news/general-pistonheads/ferrari-laferrari-technical-specifications/27262
- Tyres 265/30 R19 + 345/30 R20: https://press.pirelli.com/laferrari-fitted-with-an-asymmetrical-p-zerotm-corsa/
- Published 0-100 km/h figures: 2.6 to 3.0 s; top speed 350-352 km/h.
- ESTIMATES: all gear ratios and the final drive, 900 Nm combined torque, track, 1585 kg (published weights: 1250 dry, 1430 kerb).

## McLaren P1
- Track 1658/1604 mm, tyres 245/35ZR19 + 315/30ZR20, 900 Nm combined, 350 km/h limited, 0-100 km/h 2.8 s: https://www.ultimatecarpage.com/spec/5457/McLaren-P1.html
- 1490 kg DIN kerb weight (search excerpt): https://cars.mclaren.com/ultimate-series/p1/specification
- ESTIMATES: all gear ratios and the final drive, 8250 rpm redline.

## Estimates for all cars
Idle rpm, paint hex values, and everything in `SETUP` in src/physics/vehicle.js (torque curve shapes, tyre grip, launch grip, drag area, downforce, centre-of-gravity height, torque split, driver aids), which is tuned to match the published performance.

## Toyota Prius (ZVW30)
- 136 PS system output, front-wheel drive, 1370-1420 kg: https://www.auto-data.net/en/toyota-prius-iii-zvw30-1.8-vvt-i-136hp-hybrid-e-cvt-3551
- The five ratios are INVENTED: they stand in for the stepless hybrid transmission. 207 Nm is the electric motor's figure used for the whole system.
- NOT CONFIRMED: track widths, tyre size (195/65R15), 0-100 km/h 10.4 s, 180 km/h.

## Lexus IS 300 (XE10)
- 230 km/h, track 1495/1485 mm: https://www.ultimatecarpage.com/spec/1418/Lexus-IS-300.html
- 218 hp version: https://auto-data.net/en/lexus-is-i-xe10-300-218hp-5933 (sources range from 210 to 218 hp and from 1483 to 1575 kg)
- NOT CONFIRMED: automatic gear ratios, final drive 3.909, 0-100 km/h 7.4 s (Lexus claimed 7.1 s to 60 mph), 6400 rpm redline.

## Toyota Land Cruiser 200 4.6 (URJ202)
- 318 PS @ 5600, 460 Nm @ 3400, 2690 kg, track 1640/1635 mm: https://response.jp/assistance/catalog/model/TO/S196/F001/M008/G001/
- Six gear ratios: https://www.scribd.com/document/548899108/LC200-Spec-Table-Dec2019
- NOT CONFIRMED: final drive 3.909, 0-100 km/h 8.6 s, 205 km/h, 5900 rpm redline.

## Toyota Land Cruiser 300 3.5 twin-turbo (VJA300)
- 415 PS @ 5200, 650 Nm @ 2000-3600, 2430-2520 kg: https://www.auto-data.net/en/toyota-land-cruiser-j300-3.5l-v6-415hp-4wd-direct-shift-7-seat-45156
- Track 1667/1668 mm, tyres 265/55R20: https://www.toyota.com.bn/car/land-cruiser/land-cruiser-300
- 0-100 km/h 6.8 s (road test): https://www.citizen.co.za/wp-content/uploads/2021/10/Road-Test-Toyota-LC-300-ZX.pdf
- NOT CONFIRMED: gear ratios, final drive 3.307, 210 km/h, 6000 rpm redline.
