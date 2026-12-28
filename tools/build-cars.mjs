// Usage: node tools/build-cars.mjs [id...]   assets-src/cars/<id>.glb -> public/models/<id>.glb + <id>.race.glb
// Output is metric, faces +Z, origin on the ground midway between the axles. Nodes: body, wheel_XX (pivot at the
// hub), caliper_XX (same pivot, does not spin), steering (pivot at the rim centre, high detail only), exhaust_N. COLOR_0 alpha of opaque parts is baked occlusion. Untextured opaque parts share one material, 'trim':
// base colour is in COLOR_0, roughness/metalness come from a lookup texture addressed by TEXCOORD_0.
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { mkdirSync, statSync } from 'node:fs';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname;
const WHEELS = ['FL', 'FR', 'RL', 'RR'];

// ---- material specs. T = untextured opaque, X = textured (keeps the source maps), lens = coloured transparent.
const rgb = c => (Array.isArray(c) ? c : [c, c, c]);
const T = (color, rough, metal = 0, o = {}) => ({ mat: 'trim', color: rgb(color), rough, metal, ...o });
const X = (mat, o = {}) => ({ mat, tex: true, ...o });
const lens = (color, alpha) => ({ mat: 'lens', color: rgb(color), alpha });
const PAINT = { mat: 'paint' }, PAINT2 = { mat: 'paint2' }, GLASS = { mat: 'glass' }, TYRE = { mat: 'tyre' };
const HEAD = { mat: 'headlight' }, TAIL = { mat: 'taillight' }, BRAKE = { mat: 'brakelight' };
const I = { inside: true }; // cabin parts tolerate a coarser simplification; 'keep' parts are never simplified
const MIRROR = T(0.85, 0.03, 1, { keep: true }), RED = T([0.35, 0.004, 0.006], 0.2), ORANGE = T([0.8, 0.16, 0.01], 0.15);

const LIT = { mat: 'lit', color: [0.75, 0.8, 0.9] }, DISC = X('disc', { size: 512, metal: 0.8, rough: 0.35 }), WHEEL_LOGO = X('logo', { size: 256, metal: 0, rough: 0.3 }), SIGNS = X('signs', { size: 1024, metal: 0, rough: 0.5, race: T(0.02, 0.5) });

// Land Cruiser 200: one material covers the black exterior trim and the whole cabin, so the cabin finishes go by position.
const LC200_TRIM = p => {
  const x = Math.abs(p.x);
  if (p.z < -2.25 || p.z > 1.1 || x > 0.8 || p.y < 0.5 || p.y > 1.79) return T(0.012, 0.45);
  if (p.y > 1.6 && x < 0.6 && p.z < 0.48) return T([0.34, 0.31, 0.26], 0.9, 0, I); // headliner
  if (x < 0.735 && (x > 0.178 || p.z < -0.45) && p.y > (p.z < -0.8 ? 1 : 0.66) && p.y < 1.55 && p.z < (p.y > 0.86 ? 0.3 : 0.52)) return T([0.4, 0.33, 0.24], 0.6, 0, I); // seats
  return T(0.02, 0.6, 0, I);
};
const LC200_LAMP = p => (p.z > 0 ? HEAD : p.y > 1.6 ? BRAKE : TAIL);

// steerNode: the steering wheel is its own node in the source. wheelFit corrects sources with oversized
// show wheels: r tyre radii front/rear, w width factor, out metres to move the hubs outwards.
// steer: rim centre, tilt of the rim plane from vertical, rim radius, depth of the wheel towards the dashboard
// Extras: turn, nose points to -X in the source; wheelFit.lift raises the body, wheelFit.straight removes camber and toe;
// drop: boxes (source units), connected pieces wholly inside one are left out; graft: pieces taken from another source, s and t map it onto this one.
const CARS = {
  gtr: {
    wheelbase: 2.78, yaw: true, tyre: /M_Tire/, wheelNode: /Wheel|Tire_/, discs: { r: [0.195, 0.19], x: 0.015 },
    exhausts: /Nickel/, target: 200000, steer: { c: [0.376, 0.882, 0.2], tilt: 17.2, r: 0.186, back: 0.14 },
    mats: {
      M_Chassis_Max: X('chassis', { size: 512, race: T(0.012, 0.8) }), M_CarPaint_Max: PAINT, M_Glass_WindowFront_Low: GLASS,
      M_Opaque_PlasticSmoothBlack_Max: T(0.012, 0.35), M_Opaque_ChromeSmooth_Max: T(0.85, 0.1, 1),
      M_Opaque_PlasticRoughBlack_Max: T(0.012, 0.75), M_Glass_WindowSurroundFront_Low: T(0.005, 0.08),
      M_CarPaint_Trim_PlasticSmoothBlack_Max: T(0.01, 0.15), M_Opaque_RubberRough_Max: T(0.02, 0.85),
      M_Engine_Max: X('engine', { size: 512, race: T(0.03, 0.6) }), M_Badge_Max: X('badge', { mask: true, size: 512 }),
      Tiling: X('fabric', { size: 256, race: T(0.012, 0.8) }), Interior: X('interior', { size: 1024 }), Mirror: MIRROR,
      'Interior.001': X('gauges', { blend: true, size: 512, race: null }), Screen: X('gauges', { blend: true, size: 512, race: T(0.01, 0.1) }),
      M_Opaque_Chassis_Max: T(0.01, 0.9), M_Opaque_NickelSmooth_Max: T(0.7, 0.18, 1), M_Opaque_NickelRough_Max: T(0.55, 0.32, 1),
      M_CarPaint_Trim_NismoRed_Max: RED, M_CarPaint_Trim_CarbonA_Max: X('carbon', { size: 512 }),
      M_Opaque_AluminumSmooth_Max: T(0.6, 0.3, 1), M_CarPaint_Trim_PianoBlack_Max: T(0.005, 0.06),
      M_LightGlassNormal_Clear_Low: lens(0.02, 0.12), M_LightBucket_High: p => X(p.z > 0 ? 'headlight' : 'taillight', { size: 512 }),
      M_LightBucket_SetB_Max: p => (p.z > 0 || Math.abs(p.x) > 0.5 ? X('marker', { size: 512, race: p.z > 0 ? ORANGE : RED }) : X('brakelight', { size: 512, race: BRAKE })),
      M_GrilleA_Max: X('grille', { mask: true, size: 256 }), M_LightGlassNormal_Orange_Low: lens([1, 0.1, 0], 0.5),
      M_LGlass_InnerRed_Low: lens([0.6, 0, 0], 0.45), M_Rim_NoTint_SetNSM_Max: T(0.045, 0.2, 0.8),
      M_RimBadge_SetNSM_Max: X('badge', { mask: true, size: 512 }), M_Rim_Main_SetNSM_Max: T(0.045, 0.2, 0.8), M_Tire_Max: X('tyre', { size: 512 }),
    },
  },
  supra: {
    wheelbase: 2.47, tyre: /^tire$/, wheelNode: /Plane\.(016|018|020|074)_/, caliperNode: /Plane\.(015|017|019|069)_/,
    skipNode: /Plane\.051_/, exhaustAt: [[0.47, 0.25], [-0.47, 0.25]], target: 248000, raceTarget: 150000,
    steer: { c: [0.375, 0.789, -0.004], tilt: 17.5, r: 0.185, back: 0.065 },
    mats: {
      GlossBlackpaint: p => (/Plane\.(016|018|020|074)_/.test(p.node) ? T(0.045, 0.2, 0.8) : T(0.006, 0.12)), screen: X('screens', { size: 1024, race: T(0.01, 0.2) }), button: X('screens', { size: 1024, inside: true, race: T(0.01, 0.4, 0, I) }),
      seat: T([0.09, 0.004, 0.004], 0.55, 0, I), carbon: X('carbon', { size: 512 }), metal: T(0.12, 0.22, 1), blackleather: T(0.012, 0.7, 0, I),
      lambert1: T(0.012, 0.35), tire: TYRE, blackplate_metal: T(0.02, 0.3, 0.8), mirror: MIRROR,
      balck_tint_glass: p => (/037/.test(p.node) ? GLASS : lens(0.01, /035/.test(p.node) ? 0.35 : 0.15)),
      brake: T([0.4, 0.008, 0.008], 0.35), orange_light: ORANGE, taillights: X('taillight', { size: 256 }),
      light: p => (p.z > 0 ? HEAD : T(0.7, 0.15)), carpaint: PAINT, carplate: null, red_reflec: T([0.3, 0.004, 0.004], 0.15),
    },
  },
  aventador: {
    wheelbase: 2.7, tyre: /^Pneu$/, wheelMat: /^(Pneu|Jante|Disk|Logo|Logo_color)$/, caliperMat: /^Frein$/, target: 190000,
    steer: { c: [0.376, 0.741, 0.481], tilt: 17, r: 0.193, back: 0.085 },
    exhaustAt: [[-0.09, 0.33], [0.09, 0.33]],
    mats: {
      Body: PAINT, Chrome: T(0.05, 0.28, 0.9), Compteur: X('dash', { size: 1024, planar: true, glow: 0.8, race: T(0.01, 0.2) }), Dessous: T(0.01, 0.9),
      Disk: T(0.55, 0.32, 1), Feux_blanc: T(0.7, 0.15), Feux_chrome: T(0.5, 0.2, 1), Feux_glass: lens(0.01, 0.3), Feux_orange: ORANGE,
      Feux_rouge: RED, Feux_rouge_c: X('taillight', { size: 512 }), Feux_stop: BRAKE, Frein: X('caliper', { size: 256 }),
      Grille: X('grille', { mask: true, size: 256 }), Interieur: T(0.022, 0.62, 0, I), Interieur_LCD: X('lcd', { size: 256, glow: 0.8, race: T(0.01, 0.2) }),
      Interieur_color: T([0.35, 0.1, 0.04], 0.6, 0, I), Interieur_glass: null, Interieur_signs: X('signs', { size: 512, race: T(0.02, 0.5) }),
      Interieur_sol: T(0.012, 0.95, 0, I), Jante: T(0.045, 0.27, 0.85), LP_700: X('decal', { size: 256 }), Logo: X('logo', { size: 256, race: T([0.2, 0.13, 0.03], 0.3, 1) }),
      Logo_color: T([0.6, 0.45, 0.16], 0.25, 1), Metal_alu: T(0.5, 0.3, 1), Metal_noir: T(0.05, 0.35, 1), Miroir: MIRROR,
      Moteur: X('engine', { size: 256, race: T(0.03, 0.5) }), Partie_noir: T(0.01, 0.6), Phare: T(0.25, 0.22, 1), Phare_blanc: HEAD,
      Phare_optique: lens(0.6, 0.25), Phare_vitre: lens(0.01, 0.14), Plastique_noir: T(0.012, 0.5), Plastique_rouge: T([0.4, 0.02, 0.02], 0.4),
      Pneu: TYRE, Siege_color: T([0.35, 0.1, 0.04], 0.6, 0, I), Siege_noir: T(0.02, 0.65, 0, I), Vitre: GLASS, Vitre_noir: T(0.004, 0.06),
    },
  },
  veyron: {
    wheelbase: 2.71, tyre: /^wheel_rf\.(0|006)$/, wheelNode: /DEF- Wheel\./, latheTyres: true, calipers: { r: [0.19, 0.19], x: 0 },
    exhausts: /bump_rear_ok\.6/, target: 200000, steer: { c: [0.398, 0.804, 0.544], tilt: 13.5, r: 0.183, back: 0.13 },
    dials: [[0.3985, 1.0566, -0.526, 0.052], [0.302, 1.0187, -0.518, 0.036], [0.495, 1.0187, -0.518, 0.036], [0.315, 1.0828, -0.54, 0.016], [0.482, 1.0828, -0.54, 0.016]],
    mats: {
      secondary: PAINT, primary: PAINT2, 'chassis.1': T(0.01, 0.55), 'chassis.2': T(0.72, 0.17, 1, { keep: true }), 'chassis.4': X('decal', { size: 512, race: T(0.02, 0.5) }),
      'chassis.5': T(0.03, 0.12, 1), 'chassis.6': T(0.6, 0.2), revlight_L: T(0.7, 0.15), revlight_r: T(0.7, 0.15), indicator_lr: ORANGE, indicator_rr: ORANGE,
      indicator_lf: ORANGE, indicator_rf: ORANGE, indicator_lm: ORANGE, indicator_rm: ORANGE, breaklight_l: BRAKE, breaklight_r: BRAKE,
      'chassis_vlo.0': T(0.012, 0.7, 0, I), 'chassis.15': T(0.25, 0.25, 1, I), 'chassis.16': T([0.2, 0.07, 0.015], 0.6, 0, I), 'chassis.17': T(0.022, 0.75, 0, I),
      'chassis.18': T(0.6, 0.3), 'chassis.19': T([0.5, 0.01, 0.01], 0.4), 'chassis.20': T(0.008, 0.12, 0, I), 'chassis.21': T(0.02, 0.8, 0, I), 'chassis.22': T(0.02, 0.8),
      'chassis.23': T(0.3, 0.3), right_front_light: HEAD, left_front_light: HEAD, left_rear_light: TAIL, right_rear_light: TAIL,
      'chassis.28': T([0.24, 0.09, 0.02], 0.5, 0, I), 'glass.001': p => (p.z > 1.35 ? lens(0.01, 0.16) : p.z < -1.5 ? lens(0.01, 0.2) : GLASS),
      'chassis.30': null, 'chassis.31': X('lampparts', { size: 256 }), foglight_l: T(0.7, 0.15), foglight_r: T(0.7, 0.15),
      'bump_rear_ok.6': T(0.4, 0.25, 1), 'bump_rear_ok.7': null, 'bump_rear_ok.8': null, glass: T(0.004, 0.06),
      'movspoiler_16.0_2000.1': PAINT2, 'movspoiler3_20.0_3500.0': T(0.05, 0.35, 1), 'wheel_rf.0': TYRE, 'wheel_rf.006': TYRE,
      'wheel_rf.1': X('rim', { size: 512 }), 'wheel_rf.007': X('rim', { size: 512 }), 'wheel_rf.2': X('disc', { size: 256 }), 'wheel_rf.008': X('disc', { size: 256 }), 'hub_lf.0': null,
    },
  },
  // ---- second batch. Their PBR values are unusable (metal 1, roughness 0 nearly everywhere), so every finish is set here.
  crown: {
    wheelbase: 2.85, smoothPaint: true, tyre: /^Scene_-_Root/, wheelNode: /wheel_18x8|Object_4\.00|brakedisc.*(brake|misc)\.002_0$/, caliperNode: /brakedisc.*(chrome|badging|caliper)/,
    skipNode: /engine|engbay|v6_|_i[46]_|sensor|hybrid|swaybar|transmission|transfercase|driveshaft|diff_|lowerarm|heatshield|fueltank|tierod|steeringbox|spring_|upperarm|hub_|subframe|strut|halfshaft|shock|noski|grille\.001|glass_int|sperm/,
    steerNode: /_steer_|\/steer_/, steer: { c: [-0.385, 0.892, 0.343], tilt: 17 }, wheelFit: { r: [0.335, 0.335], w: 0.75, out: 0.012 }, target: 190000, raceTarget: 90000, exhaustAt: [[0.58, 0.31], [-0.58, 0.31]],
    mats: {
      s210_body: p => (Math.abs(p.x) > 0.641 && Math.abs(p.x) < 0.783 && p.y > 0.25 && p.y < 0.37 && p.z > 1.97 ? T([0.5, 0.51, 0.53], 0.16, 1) : PAINT), s210_glass: p => (p.z > 1.55 ? lens(0.01, 0.1) : p.z < -2.1 ? lens([0.25, 0, 0], 0.3) : GLASS), s210_lights_glass: lens([0.3, 0, 0], 0.28),
      s210_revik: X('reflector', { size: 512, metal: 0, rough: 0.2 }), s210_lights1: X('taillight', { size: 512, metal: 0, rough: 0.2 }), s210_lowhi: BRAKE,
      s210_block: p => (/grille/.test(p.node) ? T(0.012, 0.18) : /wheel_/.test(p.node) ? T(0.03, 0.4) : T(0.012, 0.45)),
      etk_wheel_03a: p => (/wheel_18x8/.test(p.node) ? T([0.40, 0.41, 0.43], 0.17, 1) : /BODY/.test(p.node) ? T(0.7, 0.12, 1) : /needle/.test(p.node) ? T(0.4, 0.4) : T(0.35, 0.3, 1, I)),
      wheel_42a: T(0.72, 0.1, 1), s210: T(0.008, 0.9), s210_interior_LOD0: p => (/foglight/.test(p.node) ? HEAD : T(0.03, 0.6, 0, I)),
      s210_leather_white_512: T([0.34, 0.29, 0.24], 0.8, 0, I), s210_carpet: T(0.014, 0.95, 0, I), s210_leatherdark: T(0.016, 0.6, 0, I), s210_seatbelt_001: T(0.02, 0.9, 0, I),
      s210_wood_057_diff: T([0.035, 0.012, 0.006], 0.12, 0, I), s210_dd: X('dash', { size: 512, metal: 0, rough: 0.3, race: T(0.01, 0.2) }), s210_screen: X('screens', { size: 512, metal: 0, rough: 0.2, glow: 0.6, race: T(0.01, 0.2) }),
      s210_numbers: LIT, s210_comp: X('lcd', { size: 512, metal: 0, rough: 0.3, race: T(0.01, 0.2) }), s210_runninglight: HEAD, s210_sigL: p => (/mirror/.test(p.node) ? lens([1, 0.25, 0], 0.7) : T([0.5, 0.4, 0.3], 0.12, 1)),
      s210_sigR: lens([1, 0.25, 0], 0.7), s210_headlight: HEAD, mirror: MIRROR, s210_stitches: T(0.15, 0.8, 0, I), s210_red: RED,
      'Scene_-_Root.002': TYRE, 'amdb11_brake.002': T(0.5, 0.3, 1), 'amdb11_misc_chrome.002': T(0.4, 0.3, 1), 'amdb11_misc.002': T(0.12, 0.4, 0.8), 'amdb11_badging.002': null, 'amdb11_caliper.002': T(0.25, 0.35, 0.9),
    },
  },
  supra4: {
    wheelbase: 2.55, tyre: /^RRpbrGlossBlack$/, tyreNode: /3_Wheel/, wheelNode: /wheel_chargespeed|3_Wheel|wheel pl.*(1disk|tormoz1)/, caliperNode: /wheel pl/,
    skipNode: /strut|shock|backface|pipe_clamp|Circle012|Rectangle041|\.002_(rubber|0)|interior_LHD_(rubber|interior|dials|seats|mats|boot|mirror)\.002/, steerNode: /_steer_/, steer: { c: [0.348, 0.766, 0.097], tilt: 19.5 }, wheelFit: { r: [0.325, 0.325], w: 0.72, out: 0.016 }, target: 150000, exhaustAt: [[0.55, 0.32]],
    mats: {
      esta80: PAINT, esta80_glass: GLASS, esta80_glass_clear: p => (p.z > 0 ? lens(0.01, 0.12) : lens(0.02, 0.2)), esta80_glass_dark: T(0.004, 0.06),
      'esta80_taillight.001': null, 'esta80_backface.001': null, 'esta80_coupe.001': null, bailey1_pipe_clamp: null, material: null, 'esta80_running.002': null, '.027': null, '.003': null, '.004': null,
      esta80_carbon: X('carbon', { size: 512, metal: 0, rough: 0.2, race: T(0.02, 0.2) }), sdd_mk4_gauges: X('gauges', { size: 1024, metal: 0, rough: 0.3, race: T(0.01, 0.3) }),
      RRpbrMatteBlack: T(0.014, 0.6, 0, I), esta80_taillight: p => (/needle/.test(p.node) ? LIT : /interior/.test(p.node) ? T(0.03, 0.5) : T(0.04, 0.2, 0.6)), RRpbrGlossBlack: p => (/3_Wheel/.test(p.node) ? TYRE : T(0.008, 0.3)),
      esta80_plastic: T(0.012, 0.5), sdd_leather: T(0.02, 0.62, 0, I), esta80_boot: T(0.016, 0.9, 0, I), mirror: MIRROR, esta80_seats: T(0.05, 0.6, 0, I), esta80_mats: T(0.016, 0.95, 0, I),
      RRpbrChrome: T(0.5, 0.2, 1), 'esta80_rubber.002': p => (/chmsl/.test(p.node) ? BRAKE : T(0.012, 0.8)), esta80_chrome: p => (/steer/.test(p.node) ? T(0.03, 0.4) : T(0.65, 0.12, 1)), esta80_black2: T(0.012, 0.4),
      headlight_matte: T(0.01, 0.35), esta80_blinker_l: ORANGE, esta80_running: HEAD, esta80_brake: TAIL, esta80_reverse: BRAKE, '.026': T(0.35, 0.4, 1), coupe_engine: T(0.2, 0.5, 1),
      sdd_mk4_symbols: X('signs', { size: 512, mask: true, metal: 0, rough: 0.5, race: null }), sdd_mk4_symbols2: X('decal', { size: 512, metal: 0, rough: 0.5, race: T(0.02, 0.5) }), sdd_stitch: T(0.02, 0.7, 0, I), esta80_interior: T(0.016, 0.8, 0, I),
      esta80_signal_R: p => (p.z < -1 ? BRAKE : ORANGE), esta80_coupe: T(0.008, 0.9), esta80_chargespeed_wheel: X('rim', { size: 256, metal: 0.9, rough: 0.2 }), '.002': T(0.6, 0.2, 1),
      '1disk.001': T(0.05, 0.4, 0.8), 'tormoz2.001': RED, '.023': RED, 'glossBlack.001': T(0.02, 0.3), 'tormoz1.001': T(0.5, 0.3, 1),
    },
  },
  r34: {
    wheelbase: 2.665, tyre: /^Material\.010$/, wheelNode: /Object_1[34]$/, wheelFit: { w: 0.76, out: 0.035 }, discs: { r: [0.16, 0.155], x: 0.0 }, target: 200000, exhaustAt: [[-0.5, 0.27]], glassAlpha: 0.93,
    mats: {
      'Material.001': PAINT, Material: lens(0.01, 0.1), 'Material.002': T(0.012, 0.35), 'Material.003': T(0.008, 0.8), 'Material.004': p => (p.z > 0 ? HEAD : T(0.012, 0.3)), 'Material.005': p => (p.y > 0.8 && p.y < 1.36 ? T(0.012, 0.3) : T(0.55, 0.2, 1)), 'Material.006': GLASS,
      'Material.008': X('grille', { size: 256, mask: true, metal: 0, rough: 0.5 }), 'Material.009': p => ((Math.abs(p.x) > 0.52 ? Math.hypot(Math.abs(p.x - 0.007) - 0.623, p.y - 0.837) < 0.05 : Math.hypot(Math.abs(p.x - 0.007) - 0.432, p.y - 0.811) < 0.04) ? TAIL : T([0.4, 0.006, 0.006], 0.12)), 'Material.010': X('tyre', { size: 512, metal: 0, rough: 0.8 }),
      'Material.011': X('marker', { size: 512, metal: 0, rough: 0.2 }), 'Material.012': T([0.2, 0.2, 0.21], 0.25, 1), 'Material.013': T(0.01, 0.3), 'Material.015': T([0.55, 0.01, 0.005], 0.2), 'Material.032': X('badge', { size: 256, metal: 0.8, rough: 0.2 }),
    },
  },
  rx7: {
    wheelbase: 2.425, tyre: /^Material\.011$/, wheelNode: /Object_(26|27|28|30|31|32|34|35|36|38|39|40)$/, wheelFit: { w: 0.85, out: 0.02 }, discs: { r: [0.157, 0.157], x: 0.0 }, target: 200000, exhaustAt: [[-0.42, 0.3]], glassAlpha: 0.8,
    mats: {
      'Material.007': PAINT, 'Material.006': T(0.012, 0.35), 'Material.009': T(0.75, 0.1, 1), 'Material.002': HEAD, 'Material.003': p => (Math.abs(p.z) > 1.75 ? T(0.006, 0.08) : GLASS), 'Material.008': lens(0.01, 0.1),
      'Material.016': lens([0.05, 0, 0], 0.4), 'Material.017': TAIL, 'Material.018': ORANGE, 'Material.019': X('badge', { size: 512, metal: 0, rough: 0.3 }), Material: T(0.008, 0.9), 'Material.001': p => (p.z < -1.3 && p.y < 0.5 ? T(0.35, 0.25, 1) : T(0.012, 0.7)),
      'Material.005': T(0.008, 0.85), 'Material.011': X('tyre', { size: 512, metal: 0, rough: 0.8 }), 'Material.014': T([0.42, 0.42, 0.43], 0.2, 1), 'Material.015': null,
    },
  },
  m4: {
    wheelbase: 2.857, smoothPaint: true, dialTilt: 17.5, dials: [[0.459, 1.0349, -0.2033, 0.044], [0.289, 1.0349, -0.2033, 0.044]], tyre: /^Scene_-_Root/, wheelNode: /wheels_enkeif|Object_4|_Scene_-_Root|brakedisc.*(brake|misc)\.002_0$/, caliperNode: /brakedisc.*(chrome|caliper)/,
    skipNode: /enginebay|\/engine|strutbrace|intake|lowerarm|upperarm|strut_|steeringbox/, steerNode: /steer_stitch/, steer: { c: [0.374, 0.889, 0.243], tilt: 22 }, wheelFit: { r: [0.339, 0.34] }, target: 200000, raceTarget: 90000, exhaustAt: [[0.35, 0.35], [-0.35, 0.35]],
    mats: {
      M4xNME_Paint: PAINT, 'M4xNME_Black': p => (/wheels_/.test(p.node) ? T([0.13, 0.13, 0.135], 0.2, 1) : /exhaust/.test(p.node) ? T(0.3, 0.2, 1) : T(0.012, 0.3)), 'M4xNME_GlassClear': p => (p.z > 1.45 ? lens(0.01, 0.1) : /bumper|mirror/.test(p.node) ? lens([0.35, 0, 0], 0.5) : GLASS),
      'M4xNME_GlassClear.005': lens([0.3, 0, 0], 0.3), 'M4xNME_GlassClear.004': T(0.005, 0.08), M4xNME_Blackint: T(0.01, 0.8), M4xNME_mechanical: T(0.03, 0.5, 0.5), M4xNME_Grille7: T(0.006, 0.6), M4xNME_silver: T(0.4, 0.25, 1),
      M4xNME_stitch: T(0.02, 0.7, 0, I), M4xNME_Buttons2: T(0.03, 0.35, 0, I), M4xNME_Buttons: p => (p.z > 1.3 ? HEAD : T(0.35, 0.3, 1, I)), M4xNME_Carbon1: T(0.014, 0.12, 0, I), M4xNME_Leather: T(0.014, 0.65, 0, I),
      M4xNME_Badge: X('badge', { size: 512, metal: 0.3, rough: 0.2 }), M4xNME_Lights: T(0.12, 0.2, 0.9), M4xNME_runningY: p => (p.z > 0 ? { mat: 'yellowlight' } : T(0.3, 0.2, 1)), M4xNME_highbeam: HEAD, M4xNME_EngineB: T(0.02, 0.5),
      M4xNME_Grille4: T(0.01, 0.6), M4xNME_Colorable1: T(0.016, 0.7, 0, I), M4xNME_Paint2: RED, M4xNME_fogred: RED, M4xNME_brake: BRAKE, 'Scene_-_Root.002': TYRE, 'amdb11_brake.002': T(0.4, 0.3, 1), 'amdb11_misc_chrome.002': T(0.4, 0.3, 1),
      'amdb11_misc.002': T(0.1, 0.4, 0.8), 'amdb11_caliper.002': T([0.42, 0.006, 0.006], 0.25), 'M4xNME_Black.002': T(0.012, 0.3), 'M4xNME_Leather.002': T(0.014, 0.65, 0, I), 'M4xNME_silver.001': T(0.5, 0.2, 1), 'M4xNME_Buttons2.001': T(0.03, 0.4, 0, I),
      'M4xNME_Paint2.002': RED, 'M4xNME_stitch.001': T(0.02, 0.8, 0, I), M4xNME_net: T(0.01, 0.9, 0, I), 'M4xNME_Colorable1.002': T(0.02, 0.8, 0, I), 'M4xNME_Carbon1.001': T(0.012, 0.12), 'M4xNME_red.001': RED, M4xNME_badge_csl: T(0.3, 0.2, 1),
      'M4xNME_taillight_top.001': TAIL, 'M4xNME_LS8.001': BRAKE, 'M4xNME_brake.002': BRAKE, 'M4xNME_Carbon1.002': T(0.012, 0.1), 'M4xNME_hud2.003': T(0.01, 0.1), 'M4xNME_Leather.005': T(0.014, 0.65, 0, I), 'M4xNME_Colorable1.005': T(0.02, 0.7, 0, I),
      'M4xNME_Carbon1.004': T(0.014, 0.12, 0, I), 'M4xNME_Grille2.003': T(0.02, 0.6, 0, I), 'M4xNME_Buttons.005': T(0.03, 0.35, 0, I),
    },
  },
  gt3rs: {
    wheelbase: 2.457, smoothPaint: true, tyre: /^Scene_-_Root/, wheelNode: /chrome_wheels|_Scene_-_Root|Object_4|brakedisc.*(amdb11_brake)\.002_0$/, caliperNode: /brakedisc/, strip: 'TwiXeR_992_',
    skipNode: /exhausttip_3_chrome|glass_int|upperarm|trailingarm|lowerarm|hub_[RF]|steeringbox|parkingbrake|gauges_screen|needle_tacho_(gauges|ID08)/, steerNode: /\/steer_3|_steer_3/, steer: { c: [0.344, 0.825, 0.246], tilt: 21 }, wheelFit: { r: [0.35, 0.367] }, target: 200000, raceTarget: 90000, exhaustAt: [[0.06, 0.29], [-0.06, 0.29]],
    mats: {
      'carPaint.003': PAINT, 'carPaint.008': T(0.01, 0.4), 'plastic_mgl_060606FF.001': T(0.01, 0.35), 'headlight_1.001': p => (/exhaust/.test(p.node) ? T(0.03, 0.4, 0.6) : /mirror/.test(p.node) ? MIRROR : T(0.02, 0.3)),
      'carbon_roof.001': X('carbon', { size: 512, metal: 0, rough: 0.16 }), 'metal_radiator.002': p => (/brakedisc/.test(p.node) ? T(0.1, 0.4, 0.8) : X('grille', { size: 256, mask: true, metal: 0, rough: 0.5 })), 'headlight_1.001_0': X('badge', { size: 256, metal: 0.4, rough: 0.25 }),
      'glass.002': p => (p.z < -1.5 ? lens([0.35, 0, 0], 0.5) : lens(0.02, 0.2)), 'symbols.004': p => (/exhaust/.test(p.node) ? T(0.45, 0.2, 1) : /brakelight/.test(p.node) ? BRAKE : /signal|headlight/.test(p.node) ? ORANGE : T(0.02, 0.5)), 'antichrome.001': T(0.012, 0.25), 'red.001': RED,
      'headlight_1.001_1': T(0.01, 0.6), 'symbols.004_0': T(0.012, 0.7), 'symbols.004_1': T(0.02, 0.6, 0, I), 'symbols.004_2': T(0.016, 0.7, 0, I), 'headlight_1.001_2': T(0.022, 0.9, 0, I),
      'glass.004': p => (/headlight/.test(p.node) ? lens(0.01, 0.1) : /fascia/.test(p.node) ? lens([0.3, 0, 0], 0.3) : /clock/.test(p.node) ? null : GLASS), 'glass_int.001': null, 'blackGlass.001': T(0.004, 0.06), 'taillight_running.001': TAIL, 'brakelight_1.002': TAIL,
      'antichrome.002': lens([0.3, 0, 0], 0.3), 'plastic_smooth.001': T(0.02, 0.2), 'led_lights.001': T(0.2, 0.16, 0.95), 'headlight_high.001': HEAD, GT3RS_black: T(0.02, 0.3), wheels_chrome_1: T([0.16, 0.16, 0.165], 0.22, 1),
      'exhausttip_antichrome.001': T(0.35, 0.2, 1), 'metal_x': null, 'ID08_fabric_002_FFFFFFFF.003': LIT, 'carpet.002': T(0.018, 0.85, 0, I), Interior_D: T(0.05, 0.35, 0.6, I), ID01_plastic_lgl_010101FF: T(0.014, 0.35, 0, I), ID06_stitch_001: X('logo', { size: 256, metal: 0, rough: 0.3 }),
      symbols_6: X('signs', { size: 512, mask: true, metal: 0, rough: 0.5, race: null }), 'symbols_1.003_0': null, 'symbols_1.003': T(0.05, 0.4), 'gauges_9000.001_0': X('gauges', { size: 512, metal: 0, rough: 0.3, race: T(0.01, 0.2) }), 'gauges_screen.001': null,
      'seat_leather_2.001': T([0.17, 0.004, 0.004], 0.6, 0, I), 'ID08_fabric_002centerconsolestructure_a.003': T([0.25, 0.004, 0.004], 0.45, 0, I), 'ID08_fabric_002_B60000FF.001': RED, 'ID03_stitch_001_111111FF.005': T([0.4, 0.006, 0.006], 0.6, 0, I),
      'ID03_stitch_001_111111FF.006': T([0.4, 0.006, 0.006], 0.6, 0, I), 'gps_screen.003': T(0.006, 0.08), 'gauges_1.003': T(0.006, 0.08), 'gauges_9000.001': T(0.1, 0.4), 'dash_clock_1.001': LIT,
      'gauges_chrome.001': T(0.4, 0.25, 1), 'gauges_chrome_2.001': T(0.4, 0.25, 1), 'int_chrome.003': T(0.35, 0.3, 1), 'int_chrome.005': T(0.2, 0.3, 1), 'int_chrome.007': T(0.2, 0.3, 1), 'ID03_stitch_001vents_a.003': T(0.3, 0.3, 1), 'ID03_stitch_001vents_a.004': T(0.02, 0.4, 0, I),
      'ID05_leather_coarse_mglshifterassy_a_2.002': T(0.25, 0.3, 1, I), 'ID05_leather_coarse_mgl_171717FF.002': T(0.25, 0.3, 1, I), 'Scene_-_Root.002': TYRE, 'amdb11_brake.002': T(0.42, 0.3, 1), 'amdb11_misc_chrome.002': T(0.3, 0.3, 1), 'amdb11_caliper.002': T([0.42, 0.006, 0.006], 0.25),
      'TwiXeR_992.001': T(0.008, 0.85), 'engine.001': T(0.02, 0.5), '*': T(0.016, 0.6, 0, I),
    },
  },
  laferrari: {
    wheelbase: 2.65, dialTilt: 3, dials: [[0.3235, 0.7953, -0.8405, 0.045]], tyre: /^tread/, wheelNode: /Object_(12[79]|1[3-8]\d)$/, caliperNode: /Object_1(15|18|21|24)$/, steer: { c: [0.3235, 0.69, 0.53], tilt: 13.3, r: 0.18, back: 0.1 }, target: 200000, raceTarget: 90000, exhaustAt: [[0.66, 0.29], [-0.66, 0.29]],
    mats: {
      // the hidden bumper skin pokes through the carbon diffuser: same finish on both
      Body: p => (p.z < (p.y < 0.32 ? -1.6 : -1.85) && p.y < 0.625 && Math.abs(p.x) > 0.08 && Math.abs(p.x) < 0.67 ? T(0.014, 0.14, 0, { keep: true }) : PAINT), black: p => (/Object_1[3-8]\d$/.test(p.node) ? T(0.02, 0.4, 0.5) : T(0.008, 0.6)), Carbon_fiber: p => T(0.014, 0.14, 0, { keep: p.z < -1.85 && p.y < 0.68 }), Disk: T(0.05, 0.35, 0.8), break_lights_glasses: lens([0.6, 0, 0], 0.55), Logos: X('decal', { size: 1024, metal: 0, rough: 0.4, race: T(0.012, 0.5) }),
      wireframe_color_0xE0C657: p => (/Object_(50|52)$/.test(p.node) ? T(0.45, 0.2, 1) : /Object_24$/.test(p.node) ? T(0.5, 0.2, 1) : /Object_84$/.test(p.node) ? HEAD : T(0.012, 0.4)), Viper: T(0.01, 0.4), breake_lights_chrom: T([0.4, 0.005, 0.005], 0.2),
      Rear_logo: X('badge', { size: 512, metal: 0.8, rough: 0.25 }), 'head_lights_glasses.002': p => (p.z > 0 ? lens(0.01, 0.1) : lens([0.2, 0, 0], 0.12)), red_light: BRAKE, Rear_headlights: T([0.4, 0.004, 0.004], 0.15), chrome: X('lampparts', { size: 512, metal: 0.9, rough: 0.15 }),
      Engine_glass: T(0.012, 0.3), Glasses: GLASS, 'Material.019': T(0.6, 0.2, 1), 'break_lights.001': BRAKE, run_lights: T(0.6, 0.2), tail_lights: TAIL, Rear_something: T(0.01, 0.6), 'Front_headlights.001': HEAD,
      Inside_stickers: X('signs', { size: 512, metal: 0, rough: 0.4, race: T(0.02, 0.5) }), 'Material.009': T(0.014, 0.6, 0, I), 'Interior_2.001': T(0.012, 0.3, 0, I), int_mirror: MIRROR, side_mirrors: MIRROR, Seets_logo: null, seats_nuts: T(0.15, 0.4, 0.8, I), material: T(0.2, 0.4, 0.9, I),
      'Material.144': RED, 'Material.146': RED, 'Material.147': RED, 'tread.001': TYRE, 'tread.002': TYRE, 'tread.003': TYRE, 'tread.004': TYRE, 'rim.001': T([0.36, 0.36, 0.37], 0.2, 1), 'rim.002': T([0.36, 0.36, 0.37], 0.2, 1),
      'disc.003': DISC, 'disc.004': DISC, 'disc.006': DISC, 'Material.113': WHEEL_LOGO, 'Material.116': WHEEL_LOGO,
    },
  },
  p1: {
    wheelbase: 2.67, tyre: /^Tyre$/, wheelNode: /Rim_[LR]|Tyre_[LR]|Brake_Disk/, caliperNode: /Susp_Hub/, steerNode: /GEO_STEER1|GEO_PAD/, steer: { c: [0.318, 0.705, 0.555], tilt: 12.5 }, target: 200000, raceTarget: 90000, exhaustAt: [[0, 0.62]],
    mats: {
      Carpaint: p => (p.z < -1.73 && p.y > 0.46 && p.y < 0.56 && Math.abs(p.x) < 0.66 ? T(0.012, 0.35) : PAINT), Carpaint_Black: T(0.008, 0.1), Details: X('badge', { size: 512, mask: true, metal: 0.3, rough: 0.3 }), material: T([0.05, 0.05, 0.052], 0.3, 0.9), Tyre: X('tyre', { size: 512, metal: 0, rough: 0.82 }), Brake_Caliper: X('caliper', { size: 256, metal: 0.2, rough: 0.35 }),
      Mechanicals: X('engine', { size: 256, metal: 0, rough: 0.6, race: T(0.02, 0.6) }), Carbon_Mult50: X('carbon', { size: 512, metal: 0, rough: 0.2 }), Matte_Black: T(0.01, 0.6), Brake_Disk: T(0.35, 0.3, 1), Taillights: X('taillight', { size: 512, metal: 0, rough: 0.2 }), Windows_alpha: GLASS, Windows: T(0.004, 0.06),
      INT_Decals_REF_spec: SIGNS, INT_Decals_REF_GLOSS: SIGNS, INT_Decals_FLAT: SIGNS, INT_Decals_REF_AT_GLOSS: SIGNS, INT_Velvet: T(0.016, 0.9, 0, I), INT_PLASTIC_Speakers: T(0.02, 0.6, 0, I), INT_carbon: X('carbon', { size: 512, metal: 0, rough: 0.2 }), INT_METAL_Aluminium: T(0.45, 0.3, 1, I),
      INT_PLASTIC_Black: T(0.014, 0.6, 0, I), INT_PLASTIC_Rubber: T(0.01, 0.7, 0, I), Mirror: MIRROR, INT_Skin_A: T(0.03, 0.6, 0, I), INT_Cuciture: T([0.5, 0.2, 0.02], 0.7, 0, I), Clear_Glass: p => (p.z > 1 ? lens(0.01, 0.1) : GLASS), INT_DISPLAY: X('screens', { size: 1024, metal: 0, rough: 0.2, race: T(0.01, 0.2) }),
      IN_Cinture: T(0.02, 0.9, 0, I), INT_Carpet: T(0.014, 0.95, 0, I), Headlights: X('headlight', { size: 512, metal: 0, rough: 0.2 }), Chrome: T(0.6, 0.12, 1), Plastics: T(0.012, 0.35), Grid2: T(0.01, 0.6), Grid1_Mult70: X('grille', { size: 256, mask: true, metal: 0, rough: 0.5 }),
    },
  },
  // ---- off-roaders
  lc200: { // SketchUp export: every face exists twice, front and back, see oneSided()
    wheelbase: 2.85, fix: prims => oneSided(prims, { back: /^tinted_window$/, shell: /^(tinted_window|windows|Color_001)$/, mirrored: /instance_2[45]\/wheel/ }), tyre: /^Material__1388$/, tyreNode: /\/wheel\//, wheelNode: /\/wheel\//, latheTyres: true, tyreRim: 0.73,
    discs: { r: [0.177, 0.172], x: -0.02, color: [0.22, 0.22, 0.23] }, wheelFit: { r: [0.4, 0.4] }, steer: { c: [0.447, 1.13, 0.462], tilt: 20, r: 0.202, back: 0.125 },
    dials: [[0.563, 1.298, -0.455, 0.055], [0.341, 1.298, -0.455, 0.055]], dialTilt: 11.2, hubCap: [0.447, 1.2139, -0.0703, 0.037], glassAlpha: 0.3, target: 200000, raceTarget: 90000, exhaustAt: [[0.47, 0.35]],
    mats: {
      body: PAINT, tinted_window: GLASS, windows: GLASS, Material__1388: LC200_TRIM, Material__1389: p => (/\/wheel\//.test(p.node) ? T([0.72, 0.72, 0.73], 0.32, 0.8) : Math.abs(p.x) > 0.88 && p.y > 1.2 && p.z > 0.4 ? MIRROR : T(0.72, 0.12, 1)), Material__1390: T(0.035, 0.28, 0.8),
      Material__1399: LC200_LAMP, Material__1408: LC200_LAMP, Material__1393: HEAD, Material__1398: p => (p.z > 1.3 ? T(0.3, 0.22, 0.9) : Math.abs(p.x) > 0.9 ? ORANGE : p.y > 1.55 ? MIRROR : T(0.12, 0.35, 0.8, I)), Material__1412: T([0.75, 0.3, 0.06], 0.15), Material__1411: ORANGE, Material__1498: p => lens(0.01, p.z > 0 ? 0.1 : 0.15), Material__1440: lens(0.01, 0.1),
      Material__1409: BRAKE, Material__1400: BRAKE, Material__1410: T([0.4, 0.008, 0.008], 0.2), Material__1567: lens([0.4, 0, 0], 0.4), Material__1460: lens([0.4, 0, 0], 0.4),
      Material__1428: T(0.6, 0.15, 1), Material__1436: T(0.6, 0.15, 1), Material__1437: T(0.45, 0.25, 1), Material__1458: T(0.4, 0.3, 1), Material__1402: T(0.5, 0.22, 1), Material__1405: T(0.008, 0.5), Material__1404: T(0.35, 0.35, 0.9), Color_001: p => (p.x > 0 ? T(0.7, 0.12, 1) : null), // the other badge says 5.7 V8
      Material__1415: T(0.12, 0.35, 0.6, I), material: null, material_0: null, Material__1572: () => null, Material__1434: () => null, Material__1435: () => null, Material__1438: () => null, // still needed by oneSided()
    },
  },
  lc300: {
    wheelbase: 2.85, tyre: /^Wheel$/, latheTyres: true, tyreRim: 0.7, wheelNode: /polySurface(34[2-9]|35\d|36\d|37[0-4]|39[237]|43[0-6]|470|48[0134]|52[0235678]|530|109[6-9])\//, caliperNode: /polySurface(48[5-9]|49[129]|50[6-9]|51[6-9])\//, skipNode: /polySurface(479|482|524|529|207|1496)\//,
    wheelFit: { r: [0.4, 0.4] }, steerNode: /polySurface(46[5-9]|537|56[4-9]|57[45]|1114|1193|1470)\//, steer: { c: [0.4255, 1.243, 0.31], tilt: 22 }, target: 240000, raceTarget: 130000, raceSkin: 0.00035, glassAlpha: 0.3, exhaustAt: [[0.483, 0.43]],
    mats: {
      CarPaint: PAINT, Textures_A: X('details', { size: 1024, metal: 0, rough: 0.5, inside: true, race: T(0.03, 0.6, 0, I) }), Chrome: p => (p.y < 0.75 && Math.abs(p.z) > 1 && Math.abs(p.z) < 1.8 ? T(0.55, 0.16, 1) : T(0.7, 0.12, 1)), BlackPlastic_Shiny: T(0.008, 0.18), BlackPlastic_Shiny2: T(0.005, 0.08),
      BlackPlastic_Rough: T(0.012, 0.65), MetalBlack: p => (Math.abs(p.x) > 0.7 && p.y < 0.65 && Math.abs(Math.abs(p.z) - 1.4) < 0.4 ? T(0.2, 0.35, 0.9) : T(0.02, 0.35, 0.6)), Metal_Grey: T(0.5, 0.2, 1), Mirror: MIRROR, Wheel: TYRE, RearMirror_Light: ORANGE, Front_Light: p => (p.z > 1.5 ? HEAD : T(0.6, 0.3)), SpotLight: HEAD,
      Light_Red_Back: TAIL, BackSpotLight: p => (p.y > 1.6 ? BRAKE : T(0.45, 0.15, 1)), Light_White_Back: T(0.7, 0.15), Light_Red_Back_Lower: RED, GlassRed: lens([0.25, 0, 0], 0.35), Light_glass: lens(0.01, 0.25),
      ClearGlass: p => (p.z > 1.6 || p.z < -2.2 && p.y < 1.3 || p.z < -2.31 && p.y > 1.728 ? lens(0.01, 0.1) : Math.abs(p.x) > 1 ? lens([1, 0.3, 0], 0.3) : Math.abs(p.x) < 0.07 && p.y > 1.7 && p.z > -1 && p.y < 1.8 ? null : GLASS),
      White_Leather_Body: T([0.5, 0.42, 0.3], 0.6, 0, I), White_Leather_Seats: T([0.5, 0.42, 0.3], 0.55, 0, I), Leather_Points: T([0.48, 0.4, 0.28], 0.6, 0, { inside: true, race: null }), Leather_Handles: T([0.05, 0.05, 0.05], 0.55, 0, I), Black_Leather: T(0.014, 0.6, 0, I), Plastic_Beige: T([0.25, 0.2, 0.13], 0.65, 0, I),
      Fabric: T([0.36, 0.29, 0.19], 0.95, 0, I), Wood: X('wood', { size: 256, metal: 0, rough: 0.2, race: T([0.03, 0.022, 0.014], 0.3, 0, I) }), Buttons: X('signs', { size: 1024, metal: 0, rough: 0.35, inside: true, race: null }),
      Screens: p => (p.z < 0 ? T(0.004, 0.06) : X('screens', { size: 1024, metal: 0, rough: 0.2, glow: 0.6, race: T(0.01, 0.2) })),
    },
  },
  prius: {
    fix: normalsFromWinding, // most normals in this source point inwards, the winding is right
    wheelbase: 2.7, turn: true, tyre: /^dbl_wheel_002/, wheelNode: /dbl_(wheel_00[12]|door_lf_ok_002|boot_ok_006|bump_fro02_005)(_ncl1_[123])?$/, caliperNode: /dbl_(mafrer_001|boot_ok_004)(_ncl1_[123])?$/,
    skipNode: /Object_16[1-8]$/, steerNode: /dbl_(boot_ok_001_ncl1_1|door_lf_ok_002_ncl1_7|door_lf_ok_003_ncl1_2|boot_ok_004_ncl1_9|boot_ok_006_ncl1_7)$/, steer: { c: [0.357, 0.937, 0.442], tilt: 23.5 }, wheelFit: { r: [0.317, 0.317], out: 0.012 }, target: 200000, raceTarget: 60000, exhaustAt: [[-0.4, 0.27]],
    // door mirrors, emblems, dashboard display and high brake light are missing in this source
    graft: { id: 'prius-alt', s: 0.4225, t: [0.6365, -0.4284, 0.1118], keep: [[[3.1, 4.7, -5.1], [4.6, 5.8, -4]], [[-4.1, 4.7, -5.1], [-3.1, 5.8, -4]], [[-0.1, 3.6, -11.1], [0.65, 4.2, -8.9]], [[-0.1, 4.85, 7.3], [0.65, 5.4, 7.7]], [[-1.2, 5.3, -5.6], [1.2, 5.65, -5.4]], [[-0.3, 6, 7.3], [0.9, 6.2, 7.7]]],
      mats: { 'Color.002': PAINT, 'Fwiperay95s41Mtl.002': T(0.012, 0.4), 'Mirror.002': MIRROR, Badgeok0011Mtl: X('badge', { size: 256, mask: true, metal: 0.3, rough: 0.25 }), Interiorpisos1Mtl: X('screens', { size: 512, metal: 0, rough: 0.3, race: T(0.01, 0.2) }), 'Brake.005': BRAKE } },
    mats: {
      dbl_boot_ok_002_ncl1_1: PAINT, dbl_boot_ok_001_ncl1_2: T(0.02, 0.65, 0, I), dbl_boot_ok_003_ncl1_5: T(0.008, 0.5), dbl_boot_ok_004: T(0.012, 0.45), dbl_boot_ok_005_ncl1_3: T(0.008, 0.9), dbl_bonnet_ok_002: T(0.008, 0.9),
      dbl_boot_ok_006_ncl1_3: p => (Math.abs(p.z) > 1.5 ? T(0.75, 0.1, 1) : T(0.45, 0.25, 1)), dbl_boot_ok_007: p => (Math.abs(p.z) > 1.8 ? null : T([0.02, 0.08, 0.2], 0.2)),
      material_0: p => (/Object_103$/.test(p.node) ? lens([0.35, 0, 0], 0.3) : /Object_(119|13)$/.test(p.node) ? lens(0.01, 0.1) : /Object_(84|85)$/.test(p.node) ? T(0.012, 0.9, 0, I) : /Object_121$/.test(p.node) ? T(0.012, 0.4) : /dbl_Side$/.test(p.node) ? MIRROR : GLASS),
      dbl_bump_fro02_001: T(0.012, 0.5), dbl_bump_fro02_002: T(0.02, 0.3), dbl_bump_fro02_004: ORANGE, dbl_bump_fro02_005: p => (/_005(_ncl1_[123])?$/.test(p.node) ? T(0.5, 0.3, 1) : /ncl1_5$/.test(p.node) ? T([0.3, 0.29, 0.27], 0.9, 0, I) : /ncl1_[68]$/.test(p.node) ? HEAD : T(0.012, 0.8)),
      dbl_door_lf_ok_002_ncl1_1: p => (/_002(_ncl1_[123])?$/.test(p.node) ? T([0.6, 0.6, 0.61], 0.3, 0.6) : T(0.008, 0.4)), dbl_door_lf_ok_004_ncl1_3: T(0.3, 0.5, 0, I), dbl_door_lf_ok_001_ncl1_6: T(0.05, 0.75, 0, I), dbl_door_lf_ok_005_ncl1_6: RED,
      dbl_door_lf_ok_006_ncl1_3: T(0.02, 0.7, 0, I), dbl_boot_ok01_001_ncl1_3: p => (p.z > 0 ? T(0.6, 0.2, 0.6) : TAIL), dbl_interior_001: T([0.1, 0.2, 0.08], 0.3), dbl_interior_003_ncl1_2: T(0.05, 0.9, 0, I), dbl_Belt_001: T(0.05, 0.5, 0.8),
      dbl_mafrer_001_ncl1_4: p => (p.z < -1.6 ? T(0.4, 0.25, 1) : T(0.25, 0.35, 0.9)), dbl_rear_lanp__001: BRAKE, dbl_wheel_002_ncl1_1: TYRE,
    },
  },
  is300: {
    wheelbase: 2.67, tyre: /^Material_#465$/, wheelMat: /RIM_|^Lip_Chrome|#465|^rotor/, caliperMat: /^Calipers$/, wheelFit: { r: [0.313, 0.313], w: 0.8, lift: 0.05, straight: true }, target: 200000, raceTarget: 90000, exhaustAt: [[-0.43, 0.24]],
    // boot wing, vortex fins, grille lettering, number plate bracket
    drop: [[[-0.6, 1, -2.2], [0.6, 1.21, -1.8]], [[-0.54, 1.32, -1.15], [0.54, 1.44, -0.92]], [[0.18, 0.57, 2.15], [0.33, 0.61, 2.19]], [[-0.18, 0.69, -2.16], [0.18, 0.89, -2.07]]],
    steer: { c: [-0.35, 0.869, 0.27], tilt: 20, r: 0.185, back: 0.1 }, dials: [[-0.355, 1.0154, -0.23, 0.042], [-0.42, 1.0104, -0.229, 0.034], [-0.29, 1.0104, -0.229, 0.034]],
    mats: {
      Body_Main_2: PAINT, Exterior_Windows: GLASS, Body_Plastics: T(0.012, 0.4), Plastic: T(0.012, 0.5), Front_Plastics: T(0.012, 0.35), plastic2: T(0.012, 0.5), CARBON1: T(0.014, 0.3), Grill: X('grille', { size: 128, metal: 0, rough: 0.5 }),
      ext_chrome: T(0.5, 0.2, 1), supra_exterior_metal: T(0.5, 0.2, 1), 'Material_#199': T(0.5, 0.2, 1), 'Material_#198': T(0.5, 0.2, 1), Mirror_Placement: MIRROR,
      Lights: p => (p.z > 0 ? X('marker', { size: 512, metal: 0, rough: 0.2 }) : Math.abs(p.x) < 0.47 ? X('brakelight', { size: 512, metal: 0, rough: 0.2 }) : p.y > 0.72 ? X('taillight', { size: 512, metal: 0, rough: 0.2 }) : X('marker', { size: 512, metal: 0, rough: 0.2 })),
      Lights_Chrome: X('headlight', { size: 512, metal: 0, rough: 0.2 }), Lights_Body: X('lampparts', { size: 512, metal: 0, rough: 0.25 }), Glass_Lights: p => (p.z > 0 ? lens(0.01, 0.1) : lens(0.02, 0.2)), Glass_Lights_2: p => (p.z < -1.9 && p.y > 0.71 ? lens([0.35, 0, 0], 0.35) : lens(0.02, 0.15)),
      '+RIM_Very_chrome.001': T(0.5, 0.2, 1), '+RIM_Cap(shiny)': T(0.03, 0.3), '+RIM_Barrel.001': T(0.1, 0.4, 0.8), '+RIM_Paintable.001': T([0.6, 0.6, 0.61], 0.3, 0.6), Lip_Chrome: T([0.6, 0.6, 0.61], 0.22, 0.7), '+RIM_Lugs_black': T(0.35, 0.25, 1), 'Material_#465': TYRE, rotor_drilled_001: T(0.5, 0.3, 1), Calipers: T(0.25, 0.35, 0.9),
      Steering_Wheel: T(0.02, 0.6), Steering_Hub: T(0.03, 0.4), Interior_Emblems_1: X('signs', { size: 512, mask: true, metal: 0, rough: 0.5, race: null }), Interior_Dashboard_Plastic: T(0.018, 0.65, 0, I), Interior_Speaker_Chrome: T(0.05, 0.4, 0.3, I), Interior_Roof_Floor: p => (p.y > (p.z < -0.8 ? 1.12 : 0.9) ? T([0.3, 0.29, 0.27], 0.9, 0, I) : T(0.014, 0.95, 0, I)),
      Interior_Plastic: T(0.014, 0.6, 0, I), Interior: T(0.03, 0.5, 0, I), Interior_Trims: T(0.02, 0.6, 0, I), Seatbelt: T(0.012, 0.9, 0, I), Stitching: T(0.05, 0.8, 0, I), Interior_Mesh_Seat: T(0.03, 0.85, 0, I), Interior_Plastic_Color: T(0.045, 0.35, 0.3, I), Interior_Leather: T(0.018, 0.6, 0, I),
      Gauge_Non_Emissive: T(0.02, 0.4), TRD_Gauge: null, TRD_Gauge_Emissive: null, Gauges_Emisive: null, Digital_Screen: null, Digital_Screen_Digits: null, Glass_Gauges: null, Defrost_Lines: null, Window_F_Interior: null, 'Material_#109685': null, // rain guards
      HELLA_HORN: null, Intercooler_Mishimoto_JLine: null, Hose: null, Chrome: null, EXT_PLATE_plastic: null, Suspension: null, Wiring: null, Engine_1: null, Engine_2: null, Engine_3: null, Engine_4: null, Engine_Bay_3: null, '1_Exhaust_Header': null, '1_Plastics': null, '1_Metals': null,
    },
  },
};
const RACE_TARGET = 70000;

// ---- geometry helpers. A "soup" is { pos, nor, uv, idx } of plain arrays in final car space.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

function extract(prim, m, scale) {
  const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0'), ix = prim.getIndices();
  const n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = [];
  // cofactor matrix: right for normals under any scale, including mirrored nodes
  const c = (a, b, d, e) => m[a] * m[e] - m[b] * m[d];
  const cof = [c(5, 6, 9, 10), c(6, 4, 10, 8), c(4, 5, 8, 9), c(9, 10, 1, 2), c(10, 8, 2, 0), c(8, 9, 0, 1), c(1, 2, 5, 6), c(2, 0, 6, 4), c(0, 1, 4, 5)];
  for (let i = 0; i < n; i++) {
    P.getElement(i, v);
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = (m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]) * scale;
    N?.getElement(i, v);
    const r = [0, 1, 2].map(k => cof[k] * v[0] + cof[3 + k] * v[1] + cof[6 + k] * v[2]), l = Math.hypot(...r) || 1;
    for (let k = 0; k < 3; k++) nor[i * 3 + k] = r[k] / l;
    if (U) { U.getElement(i, v); uv[i * 2] = v[0]; uv[i * 2 + 1] = v[1]; }
  }
  const idx = ix ? Array.from(ix.getArray()) : Array.from({ length: n }, (_, i) => i);
  return N ? { pos, nor, uv, idx } : creaseNormals({ pos, uv, idx });
}

/** Normals for sources without any: smooth, with hard edges where faces meet at more than 40 degrees. */
function creaseNormals({ pos, uv, idx }) {
  const n = idx.length, out = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), idx: Array.from({ length: n }, (_, i) => i) }, ids = new Map(), F = [], at = [];
  const vid = idx.map(i => { const key = pos.slice(i * 3, i * 3 + 3).join(); if (!ids.has(key)) ids.set(key, ids.size); return ids.get(key); });
  for (let c = 0; c < n; c += 3) {
    const [a, b, d] = [idx[c] * 3, idx[c + 1] * 3, idx[c + 2] * 3], u = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), w = [0, 1, 2].map(k => pos[d + k] - pos[a + k]);
    const g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    F.push([...g, Math.hypot(...g) || 1e-20]); for (let k = 0; k < 3; k++) (at[vid[c + k]] ??= []).push(c / 3);
  }
  idx.forEach((i, c) => {
    const f = F[c / 3 | 0], r = [0, 0, 0];
    for (const j of at[vid[c]]) { const g = F[j]; if (f[0] * g[0] + f[1] * g[1] + f[2] * g[2] >= 0.77 * f[3] * g[3]) for (let k = 0; k < 3; k++) r[k] += g[k]; }
    const l = Math.hypot(...r) || 1;
    for (let k = 0; k < 3; k++) { out.pos[c * 3 + k] = pos[i * 3 + k]; out.nor[c * 3 + k] = r[k] / l; }
    out.uv.set([uv[i * 2], uv[i * 2 + 1]], c * 2);
  });
  return out;
}

/** Turns the normals of every mesh that disagrees with its own winding. */
function normalsFromWinding(prims) {
  for (const { soup: { pos, nor, idx } } of prims) {
    let agree = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      const u = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), w = [0, 1, 2].map(k => pos[c + k] - pos[a + k]);
      agree += (u[1] * w[2] - u[2] * w[1]) * nor[a] + (u[2] * w[0] - u[0] * w[2]) * nor[a + 1] + (u[0] * w[1] - u[1] * w[0]) * nor[a + 2];
    }
    if (agree < 0) for (let i = 0; i < nor.length; i++) nor[i] *= -1;
  }
}
/** Makes winding agree with the vertex normals (three flips normals of back faces on double-sided materials). */
function fixWinding({ pos, nor, idx }) {
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const u = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), w = [0, 1, 2].map(k => pos[c + k] - pos[a + k]);
    const g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (g[0] * (nor[a] + nor[b] + nor[c]) + g[1] * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + g[2] * (nor[a + 2] + nor[b + 2] + nor[c + 2]) < 0)
      [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  }
}

class Group { // triangles of one part + one material spec
  constructor(part, spec, src) { Object.assign(this, { part, spec, src, pos: [], nor: [], uv: [], idx: [], map: new Map() }); }
  add(soup, tri) {
    for (const i of tri) {
      const p = [soup.pos[i * 3], soup.pos[i * 3 + 1], soup.pos[i * 3 + 2]], q = [soup.nor[i * 3], soup.nor[i * 3 + 1], soup.nor[i * 3 + 2]];
      const t = this.spec.tex ? [soup.uv[i * 2], soup.uv[i * 2 + 1]] : [0, 0];
      const key = p.map(x => Math.round(x * 2e4)).join() + '|' + q.map(x => Math.round(x * 60)).join() + '|' + t.map(x => Math.round(x * 4096)).join();
      let j = this.map.get(key);
      if (j === undefined) { this.map.set(key, j = this.map.size); this.pos.push(...p); this.nor.push(...q); this.uv.push(...t); }
      this.idx.push(j);
    }
  }
}

/** Replaces the normals of a dented source: evens out neighbouring face normals, then shades smoothly except across creases. */
function smoothNormals(g) {
  const F = g.idx.length / 3, ids = new Map(), at = [], vid = g.idx.map(i => {
    const key = [0, 1, 2].map(k => Math.round(g.pos[i * 3 + k] * 5000)).join();
    return ids.get(key) ?? (ids.set(key, ids.size), ids.size - 1);
  });
  let N = [], area = [];
  for (let f = 0; f < F; f++) {
    const [a, b, c] = [0, 1, 2].map(k => g.idx[f * 3 + k] * 3), P = g.pos, u = [0, 1, 2].map(k => P[b + k] - P[a + k]), w = [0, 1, 2].map(k => P[c + k] - P[a + k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    N.push(n.map(x => x / (l || 1))); area.push(l);
    for (let k = 0; k < 3; k++) (at[vid[f * 3 + k]] ??= []).push(f);
  }
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const blend = (n, faces, weight) => {
    const r = [0, 0, 0]; for (const f of faces) { const w = area[f] * weight(dot(n, N[f])); for (let k = 0; k < 3; k++) r[k] += N[f][k] * w; }
    const l = Math.hypot(...r); return l ? r.map(x => x / l) : n;
  };
  for (let pass = 0; pass < 6; pass++) N = N.map((n, f) => blend(n, [0, 1, 2].flatMap(k => at[vid[f * 3 + k]]), d => Math.exp((d - 1) / 0.05)));
  const s = { pos: [], nor: [], uv: [], idx: [] };
  g.idx.forEach((i, c) => {
    s.pos.push(...g.pos.slice(i * 3, i * 3 + 3)); s.uv.push(0, 0); s.idx.push(c);
    s.nor.push(...blend(N[c / 3 | 0], at[vid[c]], d => (d > 0.77 ? 1 : 0)));
  });
  Object.assign(g, { pos: [], nor: [], uv: [], idx: [], map: new Map() }); g.add(s, s.idx);
}

function simplifyGroup(g, err, race, raceSkin = 0.00012) {
  const idx = Uint32Array.from(g.idx), pos = Float32Array.from(g.pos), n = pos.length / 3;
  if (!err || g.spec.keep || idx.length < 60) return idx;
  const at = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) at.set([g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2], g.uv[i * 2], g.uv[i * 2 + 1]], i * 5);
  const wn = (g.spec.mat.startsWith('paint') ? 0.03 : 0.012) / MeshoptSimplifier.getScale(pos, 3), wu = g.spec.tex ? wn * 4 : 0;
  // body panels and glass show every dent in their reflections: keep them close to the source and never merge across creases
  const skin = g.spec.mat.startsWith('paint') || g.spec.mat === 'glass';
  const e = skin ? (race ? raceSkin : 0.00005) : err * (g.part === 'steering' ? 0.25 : g.spec.inside ? 4 : g.part === 'body' ? 1.6 : 1);
  return MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, 5, [wn, wn, wn, wu, wu], null, 0, e, race && !skin ? ['ErrorAbsolute', 'Prune', 'Permissive'] : ['ErrorAbsolute', 'Prune'])[0];
}

// ---- parts the sources lack
/** Closed profile [[x, r]...] revolved round the X axis. */
function lathe(profile, seg, a0 = 0, a1 = Math.PI * 2) {
  const s = { pos: [], nor: [], uv: [], idx: [] }, n = profile.length;
  for (let i = 0; i < n; i++) { // every profile edge gets its own vertices: hard edges
    const [x0, r0] = profile[i], [x1, r1] = profile[(i + 1) % n], l = Math.hypot(x1 - x0, r1 - r0) || 1, nx = -(r1 - r0) / l, nr = (x1 - x0) / l, base = s.pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      const a = a0 + (a1 - a0) * j / seg, C = Math.cos(a), S = Math.sin(a);
      s.pos.push(x0, r0 * C, r0 * S, x1, r1 * C, r1 * S); s.nor.push(nx, nr * C, nr * S, nx, nr * C, nr * S); s.uv.push(0, 0, 0, 0);
      if (j) { const b = base + j * 2; s.idx.push(b - 2, b - 1, b, b, b - 1, b + 1); }
    }
  }
  if (a1 - a0 < 6) for (const [a, d] of [[a0, -1], [a1, 1]]) { // end caps (convex profiles only)
    const b = s.pos.length / 3, C = Math.cos(a), S = Math.sin(a);
    for (const [x, r] of profile) { s.pos.push(x, r * C, r * S); s.nor.push(0, -S * d, C * d); s.uv.push(0, 0); }
    for (let i = 2; i < n; i++) s.idx.push(b, b + i - 1, b + i);
  }
  return s;
}
/** Sources with a separate back face for every front face: keeps one of the two. shell: glass and other thin parts, turned
 *  to face outwards. mirrored: nodes whose normals point inwards. Faces with only the back material are glass on both sides. */
function oneSided(prims, { back, shell, mirrored }) {
  const key = ({ pos }, t) => [0, 1, 2].map(k => Math.round((pos[t[0] * 3 + k] + pos[t[1] * 3 + k] + pos[t[2] * 3 + k]) * 3000)).join(), fronts = new Set(), seen = new Set();
  const faces = ({ idx }) => Array.from({ length: idx.length / 3 }, (_, i) => idx.slice(i * 3, i * 3 + 3));
  for (const { mat, soup } of prims) if (!back.test(mat.getName())) for (const t of faces(soup)) fronts.add(key(soup, t));
  for (const { name, mat, rule, soup } of prims) {
    if (!rule) continue;
    const { pos, nor } = soup, isBack = back.test(mat.getName()), out = shell.test(mat.getName()), flip = mirrored.test(name);
    for (let i = 0; i < pos.length; i += 3) if (flip || out && pos[i] * nor[i] + (pos[i + 1] - 1) * nor[i + 1] + pos[i + 2] * 0.6 * nor[i + 2] < 0) for (let k = 0; k < 3; k++) nor[i + k] *= -1;
    soup.idx = faces(soup).filter(t => { const q = key(soup, t); return !(isBack && fronts.has(q)) && !seen.has(q) && seen.add(q); }).flat();
  }
}
/** Smooth-shaded tyre: rounded-square section. */
function tyreSoup(r, w, rimR) {
  const h = w / 2, sec = [[-h * 0.86, rimR], [-h, rimR + (r - rimR) * 0.35], [-h * 0.98, rimR + (r - rimR) * 0.7], [-h * 0.86, r - 0.008], [-h * 0.7, r], [h * 0.7, r], [h * 0.86, r - 0.008], [h * 0.98, rimR + (r - rimR) * 0.7], [h, rimR + (r - rimR) * 0.35], [h * 0.86, rimR]];
  const grooves = [];
  for (const [x, y] of sec) { grooves.push([x, y]); if (x === -h * 0.7) for (const g of [-0.42, -0.14, 0.14, 0.42]) grooves.push([(g - 0.045) * w * 0.8, r], [(g - 0.03) * w * 0.8, r - 0.006], [(g + 0.03) * w * 0.8, r - 0.006], [(g + 0.045) * w * 0.8, r]); }
  const s = { pos: [], nor: [], uv: [], idx: [] }, n = grooves.length, seg = 72;
  for (let j = 0; j <= seg; j++) for (let i = 0; i < n; i++) {
    const a = Math.PI * 2 * j / seg, p = grooves[Math.max(0, i - 1)], q = grooves[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nx = -(q[1] - p[1]) / l, nr = (q[0] - p[0]) / l, [x, y] = grooves[i], C = Math.cos(a), S = Math.sin(a);
    s.pos.push(x, y * C, y * S); s.nor.push(nx, nr * C, nr * S); s.uv.push(0, 0);
    if (j && i) { const b = j * n + i; s.idx.push(b - n - 1, b - n, b, b, b - 1, b - n - 1); }
  }
  return s;
}
/** Lit instrument face: a disc towards the driver, tilted like the dashboard. u, a: position along and across the tilted plane. */
const DIAL = { mat: 'dial', tex: true, race: null }, DIAL_TILT = 17.7;
function dialSoup([x, u, a, r], tilt = DIAL_TILT) {
  const C = Math.cos(tilt * Math.PI / 180), S = Math.sin(tilt * Math.PI / 180), s = { pos: [], nor: [], uv: [], idx: [] };
  for (let i = 0; i < 48; i++) {
    const t = Math.PI * 2 * i / 48, p = r * Math.cos(t), q = u + r * Math.sin(t);
    s.pos.push(x - p, q * C + a * S, q * S - a * C); s.nor.push(0, S, -C); s.uv.push(0.5 + Math.cos(t) / 2, 0.5 - Math.sin(t) / 2);
    if (i > 1) s.idx.push(0, i - 1, i);
  }
  return s;
}
function dialSvg() {
  const at = (d, r) => { const t = (225 - d * 270) * Math.PI / 180; return [256 + r * Math.cos(t), 256 - r * Math.sin(t)].map(v => v.toFixed(1)); };
  const line = (d, r0, r1, w, c) => `<line x1="${at(d, r0)[0]}" y1="${at(d, r0)[1]}" x2="${at(d, r1)[0]}" y2="${at(d, r1)[1]}" stroke="${c}" stroke-width="${w}"/>`;
  let marks = '';
  for (let i = 0; i <= 32; i++) marks += line(i / 32, i % 4 ? 218 : 200, 240, i % 4 ? 4 : 9, i > 26 ? '#ff3322' : '#f4f1e8');
  for (let i = 0; i <= 8; i++) { const [x, y] = at(i / 8, 160); marks += `<text x="${x}" y="${+y + 17}" font-family="Helvetica, Arial" font-weight="bold" font-size="50" text-anchor="middle" fill="#f4f1e8">${i}</text>`; }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#0b0c10"/>${marks}${line(0.12, -30, 205, 11, '#ff4a1c')}<circle cx="256" cy="256" r="34" fill="#a85a2a"/></svg>`);
}
const moveTo = (s, h, side = 1) => { for (let i = 0; i < s.pos.length; i += 3) { s.pos[i] = s.pos[i] * side + h.x; s.nor[i] *= side; s.pos[i + 1] += h.y; s.pos[i + 2] += h.z; } return s; };

// ---- baked occlusion: rays marched through a voxel grid. Stored in COLOR_0 alpha, applied to image-based light only.
const VOX = 0.025, DIM = [100, 64, 212], ORG = [-1.25, -0.1, -2.65];
const DIRS = Array.from({ length: 40 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 40, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [r * Math.cos(a), y, r * Math.sin(a)]; });
const cell = (x, y, z) => {
  const i = Math.floor((x - ORG[0]) / VOX), j = Math.floor((y - ORG[1]) / VOX), k = Math.floor((z - ORG[2]) / VOX);
  return i < 0 || j < 0 || k < 0 || i >= DIM[0] || j >= DIM[1] || k >= DIM[2] ? -1 : (k * DIM[1] + j) * DIM[0] + i;
};
function voxelise(groups) {
  const grid = new Uint8Array(DIM[0] * DIM[1] * DIM[2]);
  for (const { pos, idx, spec } of groups) {
    if (['glass', 'lens', 'grille', 'badge'].includes(spec.mat)) continue;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], d = (p, q) => Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]);
      const n = Math.ceil(Math.max(d(a, b), d(b, c), d(a, c)) / VOX * 1.6);
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = n ? i / n : 0, v = n ? j / n : 0, w = 1 - u - v, q = cell(...[0, 1, 2].map(k => pos[a + k] * w + pos[b + k] * u + pos[c + k] * v));
        if (q >= 0) grid[q] = 1;
      }
    }
  }
  return grid;
}
function occlusion(grid, p, n, ground, floor) {
  let open = 0, sum = 0;
  for (const d of DIRS) {
    const c = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
    if (c < 0.1) continue;
    sum += c;
    let free = 1;
    for (let t = 0; t < 1.1; t += VOX) {
      const x = p[0] + n[0] * VOX * 1.8 + d[0] * t, y = p[1] + n[1] * VOX * 1.8 + d[1] * t, z = p[2] + n[2] * VOX * 1.8 + d[2] * t;
      if (ground && y < 0) { free = Math.min(1, 0.25 + t * 0.7); break; } // the road reflects some light, more when far away
      const q = cell(x, y, z);
      if (q >= 0 && grid[q]) { free = t * 0.35; break; }
    }
    open += c * free;
  }
  return floor + (1 - floor) * open / sum;
}

/** Moves the connected pieces that lie wholly inside the steering wheel's cylinder into groups of their own. */
function splitSteering(groups, { c, tilt, r, back }) {
  const C = Math.cos(tilt * Math.PI / 180), S = Math.sin(tilt * Math.PI / 180), out = [];
  for (const g of groups) {
    if (g.part !== 'body' || /^(paint|glass)/.test(g.spec.mat)) continue;
    const P = g.pos, n = P.length / 3, up = Array.from({ length: n }, (_, i) => i), weld = new Map(), fixed = new Set();
    const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < n; i++) {
      const key = [0, 1, 2].map(k => Math.round(P[i * 3 + k] * 1e4)).join();
      if (weld.has(key)) up[find(i)] = find(weld.get(key)); else weld.set(key, i);
    }
    for (let i = 0; i < g.idx.length; i += 3) for (const j of [1, 2]) up[find(g.idx[i])] = find(g.idx[i + j]);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3] - c[0], y = P[i * 3 + 1] - c[1], z = P[i * 3 + 2] - c[2], axial = y * S - z * C;
      if (Math.hypot(x, y * C + z * S) > r + 0.012 || axial < -back || axial > 0.08) fixed.add(find(i));
    }
    const turning = [], rest = [];
    for (let i = 0; i < g.idx.length; i += 3) (fixed.has(find(g.idx[i])) ? rest : turning).push(g.idx[i], g.idx[i + 1], g.idx[i + 2]);
    if (turning.length) out.push(Object.assign(new Group('steering', g.spec, g.src), { pos: P, nor: g.nor, uv: g.uv, idx: turning }));
    g.idx = rest;
  }
  return [...groups, ...out];
}

/** Triangle indices of the connected pieces that lie wholly inside one of the boxes [lo, hi] (keep) or of all the others. */
function pickPieces({ pos, idx }, boxes, keep) {
  const up = Array.from({ length: pos.length / 3 }, (_, i) => i), weld = new Map(), bounds = new Map();
  const find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < up.length; i++) { const key = pos.slice(i * 3, i * 3 + 3).join(); if (weld.has(key)) up[find(i)] = find(weld.get(key)); else weld.set(key, i); }
  for (let i = 0; i < idx.length; i += 3) for (const j of [1, 2]) up[find(idx[i])] = find(idx[i + j]);
  const inside = i => boxes.map(([lo, hi]) => [0, 1, 2].every(k => pos[i * 3 + k] >= lo[k] && pos[i * 3 + k] <= hi[k]));
  for (const i of idx) { const r = find(i), now = inside(i), old = bounds.get(r); bounds.set(r, old ? old.map((v, b) => v && now[b]) : now); }
  return idx.filter((_, i) => bounds.get(find(idx[i - i % 3])).some(Boolean) === keep);
}

/** Turns wheels about their hubs until the tyre's axis (direction of least spread) is parallel to X. */
function straighten(prims, tyres, hubs, turns) {
  hubs.forEach((h, w) => {
    const mine = (p, i) => (p[i + 2] > 0 ? 0 : 2) + (p[i] > 0 ? 0 : 1) === w, S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const { soup: { pos } } of tyres) for (let i = 0; i < pos.length; i += 3) if (mine(pos, i)) { const d = [pos[i] - h.x, pos[i + 1] - h.y, pos[i + 2] - h.z]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) S[a][b] += d[a] * d[b]; }
    const tr = S[0][0] + S[1][1] + S[2][2]; let e = [1, 0, 0];
    for (let n = 0; n < 500; n++) { e = [0, 1, 2].map(a => tr * e[a] - S[a][0] * e[0] - S[a][1] * e[1] - S[a][2] * e[2]); const l = Math.hypot(...e); e = e.map(x => x / l); }
    const [c, y, z] = e, q = 1 / (1 + c), R = [[c, y, z], [-y, 1 - y * y * q, -y * z * q], [-z, -y * z * q, 1 - z * z * q]]; // takes e to X by the shortest way
    for (const p of prims) if (turns(p)) { const { pos, nor } = p.soup; for (let i = 0; i < pos.length; i += 3) if (mine(pos, i)) for (const [a, o] of [[nor, [0, 0, 0]], [pos, [h.x, h.y, h.z]]]) {
      const d = [a[i] - o[0], a[i + 1] - o[1], a[i + 2] - o[2]]; for (let k = 0; k < 3; k++) a[i + k] = o[k] + R[k][0] * d[0] + R[k][1] * d[1] + R[k][2] * d[2];
    } }
  });
}

// ---- load source into groups
async function load(id) {
  const cfg = CARS[id], doc = await io.read(`${ROOT}assets-src/cars/${id}.glb`), prims = [];
  for (const node of doc.getRoot().listNodes()) for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    if (prim.getMode() < 4) continue; // edge lines
    let name = node.getName(); for (let p = node.getParentNode(); p; p = p.getParentNode()) name = p.getName() + '/' + name;
    if (cfg.skipNode?.test(name)) continue;
    const mat = prim.getMaterial();
    const key = mat.getName().replace(cfg.strip ?? '', ''), rule = key in cfg.mats ? cfg.mats[key] : cfg.mats['*'];
    if (rule === undefined) throw new Error(`${id}: unmapped material ${key}`);
    if (!rule) continue;
    const soup = extract(prim, node.getWorldMatrix(), 1);
    if (cfg.drop) soup.idx = pickPieces(soup, cfg.drop, false);
    prims.push({ name, mat, rule, soup });
  }
  if (cfg.graft) for (const node of (await io.read(`${ROOT}assets-src/cars/${cfg.graft.id}.glb`)).getRoot().listNodes()) for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    const mat = prim.getMaterial(), rule = cfg.graft.mats[mat.getName()], { s, t } = cfg.graft;
    if (!rule) continue;
    const soup = extract(prim, node.getWorldMatrix(), 1), { pos, nor } = soup;
    soup.idx = pickPieces(soup, cfg.graft.keep, true);
    for (let i = 0; i < pos.length; i += 3) { // the graft looks to -Z, the car to -X
      [pos[i], pos[i + 1], pos[i + 2]] = [pos[i + 2] * s + t[0], pos[i + 1] * s + t[1], -pos[i] * s + t[2]]; [nor[i], nor[i + 2]] = [nor[i + 2], -nor[i]];
    }
    prims.push({ name: 'graft/' + node.getName(), mat, rule, soup });
  }
  // hubs from the tyres: average of the bounds of each quadrant
  const all = prims.filter(p => cfg.tyre.test(p.mat.getName()) && (cfg.tyreNode?.test(p.name) ?? true)), box = () => ({ lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
  const grow = (b, x, y, z) => [x, y, z].forEach((v, k) => { b.lo[k] = Math.min(b.lo[k], v); b.hi[k] = Math.max(b.hi[k], v); });
  const measure = () => {
    const total = box(), q = WHEELS.map(box);
    for (const { soup: { pos } } of all) for (let i = 0; i < pos.length; i += 3) grow(total, pos[i], pos[i + 1], pos[i + 2]);
    const mid = (total.lo[2] + total.hi[2]) / 2, mx = (total.lo[0] + total.hi[0]) / 2;
    for (const { soup: { pos } } of all) for (let i = 0; i < pos.length; i += 3) grow(q[(pos[i + 2] > mid ? 0 : 2) + (pos[i] > mx ? 0 : 1)], pos[i], pos[i + 1], pos[i + 2]);
    return q.map(({ lo, hi }) => ({ x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: (hi[1] - lo[1] + hi[2] - lo[2]) / 4, w: hi[0] - lo[0], low: lo[1] }));
  };
  const each = fn => { for (const { soup } of prims) for (let i = 0; i < soup.pos.length; i += 3) fn(soup.pos, soup.nor, i); };
  if (cfg.yaw) each((p, n, i) => { for (const a of [p, n]) { a[i] *= -1; a[i + 2] *= -1; } });
  if (cfg.turn) each((p, n, i) => { for (const a of [p, n]) [a[i], a[i + 2]] = [a[i + 2], -a[i]]; });
  const h0 = measure(), zF = (h0[0].z + h0[1].z) / 2, zR = (h0[2].z + h0[3].z) / 2, k = cfg.wheelbase / (zF - zR);
  const x0 = h0.reduce((s, h) => s + h.x, 0) / 4, y0 = Math.min(...h0.map(h => h.low)), z0 = (zF + zR) / 2;
  each((p, n, i) => { p[i] = (p[i] - x0) * k; p[i + 1] = (p[i + 1] - y0) * k; p[i + 2] = (p[i + 2] - z0) * k; });
  cfg.fix?.(prims);
  const turning = ({ name, mat }) => cfg.wheelNode?.test(name) || cfg.caliperNode?.test(name) || (!cfg.wheelNode && (cfg.wheelMat?.test(mat.getName()) || cfg.caliperMat?.test(mat.getName())));
  if (cfg.wheelFit?.straight) straighten(prims, all, measure(), turning);
  const hubs = measure();
  if (cfg.wheelFit) { // resize the wheels about their hubs, then lower the car onto the new tyres
    const { r = [], w: width = 1, out = 0, lift = 0 } = cfg.wheelFit;
    const scale = hubs.map((h, w) => (r[w < 2 ? 0 : 1] ?? h.r) / h.r), drop = hubs.reduce((sum, h, w) => sum + h.y - h.r * scale[w], 0) / 4 - lift;
    for (const prim of prims) {
      const { pos } = prim.soup, turns = turning(prim);
      for (let i = 0; i < pos.length; i += 3) {
        if (!turns) { pos[i + 1] -= drop; continue; }
        const w = (pos[i + 2] > 0 ? 0 : 2) + (pos[i] > 0 ? 0 : 1), h = hubs[w];
        pos[i] = h.x + Math.sign(h.x) * out + (pos[i] - h.x) * width;
        pos[i + 1] = h.r * scale[w] + (pos[i + 1] - h.y) * scale[w]; pos[i + 2] = h.z + (pos[i + 2] - h.z) * scale[w];
      }
    }
    hubs.forEach((h, w) => { h.x += Math.sign(h.x) * out; h.r *= scale[w]; h.w *= width; });
  }
  for (const h of hubs) h.y = h.r; // stand exactly on the ground

  const groups = new Map(), put = (part, spec, src, soup, tri, key = '') => {
    const id2 = part + '|' + spec.mat + '|' + (src?.getName() ?? '') + key;
    if (!groups.has(id2)) groups.set(id2, new Group(part, spec, src));
    groups.get(id2).add(soup, tri);
  };
  const exhaust = [];
  for (const { name, mat, rule, soup } of prims) {
    fixWinding(soup);
    const mn = mat.getName(), { pos, idx } = soup;
    const isWheel = cfg.wheelNode?.test(name), isCal = cfg.caliperNode?.test(name);
    if (cfg.latheTyres && cfg.tyre.test(mn) && (cfg.tyreNode?.test(name) ?? true)) continue;
    if (cfg.exhausts?.test(mn)) exhaust.push(pos);
    for (let i = 0; i < idx.length; i += 3) {
      const tri = [idx[i], idx[i + 1], idx[i + 2]], p = { node: name };
      ['x', 'y', 'z'].forEach((a, q) => { p[a] = (pos[tri[0] * 3 + q] + pos[tri[1] * 3 + q] + pos[tri[2] * 3 + q]) / 3; });
      const spec = typeof rule === 'function' ? rule(p) : rule;
      if (!spec) continue;
      const w = (p.z > 0 ? 0 : 2) + (p.x > 0 ? 0 : 1), h = hubs[w];
      const near = Math.hypot(p.y - h.y, p.z - h.z) < h.r * 1.02 && Math.abs(p.x - h.x) < h.w * 0.62;
      const part = isWheel || (near && cfg.wheelMat?.test(mn)) ? 'wheel_' + WHEELS[w] : isCal || (near && cfg.caliperMat?.test(mn)) ? 'caliper_' + WHEELS[w] : cfg.steerNode?.test(name) ? 'steering' : 'body';
      put(part, spec, mat, soup, tri, JSON.stringify(spec));
    }
  }
  hubs.forEach((h, w) => {
    const front = w < 2, side = w % 2 ? -1 : 1, addAll = (part, spec, s) => { fixWinding(s); for (let i = 0; i < s.idx.length; i += 3) put(part, spec, null, s, s.idx.slice(i, i + 3), JSON.stringify(spec)); };
    if (cfg.latheTyres) addAll('wheel_' + WHEELS[w], TYRE, moveTo(tyreSoup(h.r, h.w, h.r * (cfg.tyreRim ?? 0.745)), h));
    const D = cfg.discs ?? cfg.calipers; if (!D) return;
    const R = D.r[front ? 0 : 1], x = D.x;
    if (cfg.discs) {
      addAll('wheel_' + WHEELS[w], T(0.55, 0.32, 1), moveTo(lathe([[x - 0.016, R * 0.55], [x - 0.016, R], [x + 0.016, R], [x + 0.016, R * 0.55]], 56), h, side));
      addAll('wheel_' + WHEELS[w], T(0.03, 0.5, 0.5), moveTo(lathe([[x - 0.02, 0.03], [x - 0.02, R * 0.56], [x + 0.03, R * 0.56], [x + 0.045, R * 0.5], [x + 0.045, 0.03]], 40), h, side));
    }
    // six-piston style block straddling the disc: behind the axle in front, ahead of it at the rear
    const c = front ? -Math.PI / 2 : Math.PI / 2, a = 0.62, b = 0.006;
    addAll('caliper_' + WHEELS[w], T(D.color ?? [0.4, 0.008, 0.008], 0.3), moveTo(lathe([[x - 0.05, R * 0.68], [x - 0.05, R * 1.0], [x - 0.05 + b * 3, R * 1.1], [x + 0.05 - b * 3, R * 1.1], [x + 0.05, R * 1.0], [x + 0.05, R * 0.68]], 14, c - a, c + a), h, side));
  });

  for (const d of cfg.dials ?? []) { const s = dialSoup(d, cfg.dialTilt); fixWinding(s); for (let i = 0; i < s.idx.length; i += 3) put('body', DIAL, null, s, s.idx.slice(i, i + 3)); }

  if (cfg.hubCap) { const s = dialSoup(cfg.hubCap, 17.3), spec = T(0.09, 0.3); fixWinding(s); for (let i = 0; i < s.idx.length; i += 3) put('body', spec, null, s, s.idx.slice(i, i + 3), 'hubCap'); } // the emblem on the steering wheel is full of holes

  for (const g of groups.values()) if (g.spec.planar) { // broken source UVs: project the picture from the driver's side
    const b = box(), P = g.pos; for (let i = 0; i < P.length; i += 3) grow(b, P[i], P[i + 1], P[i + 2]);
    for (let i = 0; i < P.length / 3; i++) { g.uv[i * 2] = (P[i * 3] - b.lo[0]) / (b.hi[0] - b.lo[0]); g.uv[i * 2 + 1] = (P[i * 3 + 1] - b.lo[1]) / (b.hi[1] - b.lo[1]); }
  }

  if (cfg.smoothPaint) for (const g of groups.values()) if (g.spec === PAINT) smoothNormals(g);

  let outlets = [];
  if (cfg.exhaustAt) { let z = 1e9; for (const g of groups.values()) if (g.part === 'body') for (let i = 0; i < g.pos.length; i += 3) if (Math.abs(g.pos[i]) < 0.55 && g.pos[i + 1] < 0.4) z = Math.min(z, g.pos[i + 2]); outlets = cfg.exhaustAt.map(([x, y]) => [x, y, z]); } else {
    const sides = [box(), box()];
    for (const pos of exhaust) for (let i = 0; i < pos.length; i += 3) grow(sides[pos[i] > 0 ? 0 : 1], pos[i], pos[i + 1], pos[i + 2]);
    outlets = sides.map(({ lo, hi }) => [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]);
  }
  return { cfg, groups: cfg.steer && !cfg.steerNode ? splitSteering([...groups.values()], cfg.steer) : [...groups.values()], hubs, outlets, extras: doc.getRoot().getAsset().extras };
}

// ---- write one detail level
async function write(id, car, race, file) {
  const groups = car.groups.map(g => {
    if (!race) return g;
    const part = g.part === 'steering' ? 'body' : g.part, spec = g.spec.race === undefined ? g.spec : g.spec.race;
    return spec && Object.assign(Object.create(g), { part, spec });
  }).filter(Boolean);
  const target = race ? car.cfg.raceTarget ?? RACE_TARGET : car.cfg.target;
  let err = 0, cut = groups.map(g => simplifyGroup(g, 0));
  const count = () => cut.reduce((s, i) => s + i.length / 3, 0);
  if (count() > target) {
    let lo = 1e-6, hi = 0.08;
    for (let i = 0; i < 9; i++) { err = Math.sqrt(lo * hi); cut = groups.map(g => simplifyGroup(g, err, race, car.cfg.raceSkin)); if (count() > target) lo = err; else hi = err; }
    err = hi; cut = groups.map(g => simplifyGroup(g, err, race, car.cfg.raceSkin));
  }

  const doc = new Document(), buf = doc.setLogger(new Logger(Logger.Verbosity.ERROR)).createBuffer(), scene = doc.createScene(id), textures = new Map(), mats = new Map();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  doc.getRoot().getAsset().extras = { ...car.extras, modified: 'Rescaled, regrouped, simplified and re-materialised for a racing game' };
  const texture = async (t, size, flatA) => {
    if (!t) return null;
    const S = race ? Math.min(size, 256) : size, key = t.getImage().length + t.getName() + S + flatA;
    if (!textures.has(key)) {
      let im = sharp(t.getImage()).resize(S, S, { fit: 'inside', withoutEnlargement: true });
      textures.set(key, doc.createTexture(key).setImage(await im.webp({ quality: 88, alphaQuality: 90 }).toBuffer()).setMimeType('image/webp'));
    }
    return textures.get(key);
  };
  const N = 32, orm = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) orm.set([255, Math.round(x / (N - 1) * 255), Math.round(y / (N - 1) * 255)], (y * N + x) * 3);
  const material = async g => {
    const { mat, tex, size, mask, blend, glow, metal, rough } = g.spec;
    if (mats.has(mat)) return mats.get(mat);
    const m = doc.createMaterial(mat).setDoubleSided(!['glass', 'lens'].includes(mat)).setMetallicFactor(0).setRoughnessFactor(0.5);
    mats.set(mat, m);
    if (mat === 'trim') {
      const t = doc.createTexture('orm').setImage(await sharp(orm, { raw: { width: N, height: N, channels: 3 } }).webp({ lossless: true }).toBuffer()).setMimeType('image/webp');
      m.setMetallicRoughnessTexture(t).setMetallicFactor(1).setRoughnessFactor(1);
      m.getMetallicRoughnessTextureInfo().setWrapS(33071).setWrapT(33071).setMinFilter(9729).setMagFilter(9729);
    } else if (mat === 'dial') {
      m.setBaseColorTexture(doc.createTexture('dial').setImage(await sharp(dialSvg()).webp({ quality: 88 }).toBuffer()).setMimeType('image/webp')).setRoughnessFactor(0.4);
    } else if (tex) {
      const s = g.src;
      m.setBaseColorTexture(await texture(s.getBaseColorTexture(), size)).setBaseColorFactor(s.getBaseColorFactor());
      m.setMetallicFactor(s.getMetallicFactor()).setRoughnessFactor(s.getRoughnessFactor()).setMetallicRoughnessTexture(await texture(s.getMetallicRoughnessTexture(), 128));
      if (!race || mat === 'grille') m.setNormalTexture(await texture(s.getNormalTexture(), size));
      m.setEmissiveTexture(await texture(s.getEmissiveTexture(), size)).setEmissiveFactor(s.getEmissiveFactor());
      if (metal !== undefined) m.setMetallicFactor(metal).setRoughnessFactor(rough).setMetallicRoughnessTexture(null);
      if (glow) m.setEmissiveTexture(m.getBaseColorTexture()).setEmissiveFactor([glow, glow, glow]);
      if (mask) { const c = s.getBaseColorFactor(); m.setAlphaMode('MASK').setAlphaCutoff(0.4).setBaseColorFactor([c[0], c[1], c[2], 1]); }
      if (blend) m.setAlphaMode('BLEND');
    } else if (mat === 'glass') m.setBaseColorFactor([0.01, 0.012, 0.012, car.cfg.glassAlpha ?? 0.45]).setRoughnessFactor(0.02).setAlphaMode('BLEND');
    else if (mat === 'lens') m.setRoughnessFactor(0.03).setAlphaMode('BLEND');
    else if (mat === 'tyre') m.setBaseColorFactor([0.012, 0.012, 0.013, 1]).setRoughnessFactor(0.82);
    else if (mat === 'headlight') m.setBaseColorFactor([0.8, 0.8, 0.8, 1]).setRoughnessFactor(0.2);
    else if (mat === 'yellowlight') m.setBaseColorFactor([0.8, 0.5, 0.05, 1]).setRoughnessFactor(0.2);
    else if (mat === 'lit') m.setRoughnessFactor(0.4);
    else m.setBaseColorFactor([0.5, 0.01, 0.01, 1]).setRoughnessFactor(0.25);
    return m;
  };

  const parts = new Map();
  for (const [i, g] of groups.entries()) {
    if (!cut[i].length) continue;
    if (!parts.has(g.part)) parts.set(g.part, new Map());
    const byMat = parts.get(g.part);
    if (!byMat.has(g.spec.mat)) byMat.set(g.spec.mat, []);
    byMat.get(g.spec.mat).push([g, cut[i]]);
  }
  const grids = { body: voxelise(car.groups), wheel: voxelise(car.groups.filter(g => /^(wheel|caliper)/.test(g.part))) };
  const nodes = {}, stats = { prims: 0, tris: 0 };
  for (const [part, byMat] of [...parts].sort()) {
    const cabin = part === 'body' || part === 'steering', [x, y, z] = part === 'steering' ? car.cfg.steer.c : [0, 0, 0], h = cabin ? { x, y, z } : car.hubs[WHEELS.indexOf(part.slice(-2))];
    const mesh = doc.createMesh(part + '_mesh');
    nodes[part] = doc.createNode(part).setTranslation([h.x, h.y, h.z]).addChild(doc.createNode(part + '_geo').setMesh(mesh));
    if (part === 'steering') nodes[part].setExtras({ tilt: car.cfg.steer.tilt * Math.PI / 180 });
    scene.addChild(nodes[part]);
    for (const list of byMat.values()) {
      const pos = [], nor = [], uv = [], col = [], idx = [], spec0 = list[0][0].spec, transparent = spec0.mat === 'glass' || spec0.mat === 'lens';
      for (const [g, tris] of list) {
        const remap = new Map();
        for (const j of tris) {
          if (!remap.has(j)) {
            remap.set(j, pos.length / 3);
            pos.push(g.pos[j * 3] - h.x, g.pos[j * 3 + 1] - h.y, g.pos[j * 3 + 2] - h.z); nor.push(g.nor[j * 3], g.nor[j * 3 + 1], g.nor[j * 3 + 2]);
            if (g.spec.tex) uv.push(g.uv[j * 2], g.uv[j * 2 + 1]);
            else if (g.spec.mat === 'trim') uv.push((g.spec.rough * (N - 1) + 0.5) / N, (g.spec.metal * (N - 1) + 0.5) / N);
            if (spec0.mat === 'lens') col.push(...g.spec.color, g.spec.alpha);
            else if (!transparent) col.push(...(g.spec.color ?? [1, 1, 1]), occlusion(cabin ? grids.body : grids.wheel, g.pos.slice(j * 3, j * 3 + 3), g.nor.slice(j * 3, j * 3 + 3), cabin, !cabin || spec0.mat.startsWith('paint') ? 0.5 : 0.25));
          }
          idx.push(remap.get(j));
        }
      }
      const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
      const prim = doc.createPrimitive().setMaterial(await material(list[0][0])).setIndices(acc('SCALAR', new Uint32Array(idx)))
        .setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)));
      if (uv.length) prim.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)));
      if (col.length) prim.setAttribute('COLOR_0', acc('VEC4', new Float32Array(col)));
      mesh.addPrimitive(prim); stats.prims++; stats.tris += idx.length / 3;
    }
  }
  car.outlets.forEach((p, i) => scene.addChild(doc.createNode('exhaust_' + i).setTranslation(p)));

  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 15, quantizeNormal: 12, quantizeTexcoord: 13, quantizeColor: 12 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(file, doc);
  console.log(`${file.split('/').pop().padEnd(20)} ${(statSync(file).size / 1e6).toFixed(2)} MB  ${stats.tris} tris  ${stats.prims} draws  err ${(err * 1000).toFixed(2)} mm`);
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
io.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
mkdirSync(ROOT + 'public/models', { recursive: true });
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(CARS)) {
  const car = await load(id), f = n => +n.toFixed(3), [a, b, c, d] = car.hubs;
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const g of car.groups) for (let i = 0; i < g.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], g.pos[i]); hi[i % 3] = Math.max(hi[i % 3], g.pos[i]); }
  console.log(`== ${id}: radius F ${f(a.r)} R ${f(c.r)}, track F ${f(a.x - b.x)} R ${f(c.x - d.x)}, tyre width F ${f(a.w)} R ${f(c.w)}, L ${f(hi[2] - lo[2])} W ${f(hi[0] - lo[0])} H ${f(hi[1])} lowest ${f(lo[1])}, exhausts ${JSON.stringify(car.outlets.map(p => p.map(f)))}`);
  await write(id, car, false, `${ROOT}public/models/${id}.glb`);
  await write(id, car, true, `${ROOT}public/models/${id}.race.glb`);
}
