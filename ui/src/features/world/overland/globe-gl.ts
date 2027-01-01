import { GH, GW } from '../../../domain/world/globe-grid'
import { KINDS, KM, LINE } from '../../../domain/world/land'
import type { CloudCover } from '../../../platform/world/clouds'
import { noteRenderEvent, noteWebGLStatus } from '../../../platform/diagnostics/render-perf'
import { bytesIn, letGo } from '../art/canvas'
import { GLOBE, RAMPS, color, mix, type Color } from '../art/palette'
import { dusk } from '../art/thorns'
import { FINE, INSIDE, LEAST, OFFSHORE, RELIEF, type GlobeCells, type GlobeDisc } from './globe-cells'
import { BRAMBLE, LAND, NIGHT, STEPS, TONES } from './globe-tones'
import { WEAVE, weave } from './globe-weave'
import { coming } from './motion'
import type { Coast } from './page-worker'
import type { LitTongue, Outbreak } from './globe-painter'
import type { ActiveStorm, GlobeInPicture } from './weather-painter'

/** WebGL 1.0 GPU backend for `GlobePainter`: renders the exact same pixel-art globe,
 * day/night shading, ocean depths, smooth/exact coastlines, bramble weave, glowing
 * languages, live clouds, atmosphere haze, outbreak spread, and golden rims in a
 * single fullscreen draw call with zero per-frame `putImageData` uploads.
 *
 * Uses strictly WebGL 1.0 + GLSL ES 1.00 (8 texture units, RGBA/LUMINANCE UNSIGNED_BYTE,
 * zero extensions) so it works on Safari 15 / macOS 12 Monterey / Intel HD 6000 / iOS 15+.
 * Falls back cleanly to the CPU 2D painter whenever WebGL is unavailable or lost. */

const PAL_W = 128
const PAL_H = 5
const COL_PALE = 46
const COL_CLOUD = 76
const COL_AIR = 79
const COL_GOLD = 84
const COL_OUTBREAK = 88

const PALE = KINDS.map(k => GLOBE.land[k].map(t => dusk(color(t))))
const CLOUD = [0.55, 0.34, 0.16, 0, 0].map(k =>
  Uint32Array.from([GLOBE.cloud[0], GLOBE.cloud[1], GLOBE.cloud[2]], t => mix(t, NIGHT, k)),
)
const GOLD_RIM: readonly Color[] = [RAMPS.gold[3], RAMPS.gold[4], RAMPS.gold[5], color('ffffff')]

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

const FRAG_SRC = `
precision highp float;

uniform sampler2D uBase;
uniform sampler2D uClear;
uniform sampler2D uPalette;
uniform sampler2D uWeave;
uniform sampler2D uTongues;
uniform sampler2D uWeather;
uniform sampler2D uCoast;
uniform sampler2D uAux;

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uSinLat;
uniform float uCosLat;
uniform float uHome;
uniform vec3 uSun;
uniform float uClock;
uniform float uClouds;
uniform float uTint;
uniform float uBare;
uniform float uAlone;
uniform float uHasSky;
uniform float uHasWeather;
uniform float uSoftWeather;
uniform vec2 uWeatherSize;
uniform float uHasCoast;
uniform vec4 uCoastWin;
uniform vec2 uCoastSize;
uniform float uHasOutbreak;
uniform float uOutbreakNow;
uniform vec2 uOutbreakSize;
uniform float uTongueCount;
uniform float uTongueMode;
uniform vec3 uTongueColor0;
uniform vec3 uTongueColor1;
uniform vec3 uTongueColor2;
uniform vec3 uTongueColor3;
uniform float uStormCount;
uniform vec4 uStorm0;
uniform vec4 uStorm1;
uniform vec4 uStorm2;
uniform vec4 uStorm3;
uniform vec4 uStorm4;
uniform vec4 uStorm5;
uniform vec4 uStormSeedsA;
uniform vec2 uStormSeedsB;
uniform float uDense;
uniform float uFiner;
uniform float uThrough;
uniform float uThick;

const float GW = ${GW.toFixed(1)};
const float GH = ${GH.toFixed(1)};
const float INV_GW = ${(1 / GW).toFixed(10)};
const float INV_GH = ${(1 / GH).toFixed(10)};
const float INV_WEAVE = ${(1 / WEAVE).toFixed(10)};
const float TWO_PI = 6.28318530718;
const float PI = 3.14159265359;
const float INV_TWO_PI = 0.15915494309;
const float INV_PI = 0.31830988618;
const float NORTH = ${(GH * 16 / 180).toFixed(4)};
const float SOUTH = ${(GH * 152 / 180).toFixed(4)};
const float LINE_V = ${LINE.toFixed(4)};
const float LEAST_V = ${LEAST.toFixed(4)};
const float INV_FINE = ${(1 / FINE).toFixed(10)};

float bayer4(vec2 p) {
  float x = mod(p.x, 4.0);
  float y = mod(p.y, 4.0);
  float x0 = mod(x, 2.0);
  float y0 = mod(y, 2.0);
  float x1 = floor(x * 0.5);
  float y1 = floor(y * 0.5);
  float b0 = y0 * 3.0 + x0 * (2.0 - 4.0 * y0);
  float b1 = y1 * 3.0 + x1 * (2.0 - 4.0 * y1);
  return (4.0 * b0 + b1 + 0.5) * 0.0625 - 0.5;
}

float hash2f(float x, float y, float seed) {
  return fract(sin(dot(vec2(x, y) + vec2(seed * 13.7, seed * 7.3), vec2(12.9898, 78.233))) * 43758.5453);
}

float valueNoise2(vec2 p, float seed) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2f(i.x, i.y, seed);
  float b = hash2f(i.x + 1.0, i.y, seed);
  float c = hash2f(i.x, i.y + 1.0, seed);
  float d = hash2f(i.x + 1.0, i.y + 1.0, seed);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float stormGlow(vec2 pxpy, vec4 storm, float seed) {
  vec2 off = (pxpy + 0.5 - storm.xy) / storm.z;
  float out2 = dot(off, off);
  if (out2 >= 1.0) return 0.0;
  float near = 1.0 - out2 - out2 * 1.1 * valueNoise2(vec2(off.x * 2.4 + seed * 7.3, off.y * 2.4), 79.0);
  if (near <= 0.0) return 0.0;
  return storm.w * near * sqrt(near);
}

vec3 pal(float col, float stepRow) {
  return texture2D(uPalette, vec2((col + 0.5) / ${PAL_W.toFixed(1)}, (stepRow + 0.5) / ${PAL_H.toFixed(1)})).rgb;
}

vec4 sampleBase(float col, float row) {
  float c = mod(col + GW, GW);
  float r = clamp(row, 0.0, GH - 1.0);
  return texture2D(uBase, vec2((c + 0.5) * INV_GW, (r + 0.5) * INV_GH));
}

vec4 sampleClear(float col, float row) {
  float c = mod(col + GW, GW);
  float r = clamp(row, 0.0, GH - 1.0);
  return texture2D(uClear, vec2((c + 0.5) * INV_GW, (r + 0.5) * INV_GH));
}

float decodeInside(vec4 cl) {
  float hi = floor(cl.r * 255.0 + 0.5);
  float lo = floor(cl.g * 15.0 + 0.5);
  return (hi * 16.0 + lo) * INV_FINE + LEAST_V;
}

float depthOf(float offshore, float dither) {
  float away = offshore * 1.1 + dither * 2.0;
  if (away < 2.2) return 0.0;
  if (away < 5.0) return 1.0;
  if (away < 10.0) return 2.0;
  if (away < 20.0) return 3.0;
  if (away < 38.0) return 4.0;
  return 5.0;
}

float heightOf(float relief) {
  if (relief > 150.0) return 2.0;
  if (relief > 70.0 || mod(floor(relief * 0.03125), 2.0) >= 0.5) return 1.0;
  return 0.0;
}

vec4 spaceColor(vec2 pxpy) {
  if (uHasSky > 0.5) {
    return texture2D(uAux, (pxpy + 0.5) / uSize);
  }
  return vec4(0.0);
}

void main() {
  float px = floor(gl_FragCoord.x);
  float py = floor(uSize.y - gl_FragCoord.y);
  float per = 1.0 / uRadius;
  float x = (px + 0.5 - uCenter.x) * per;
  float y = (uCenter.y - py - 0.5) * per;
  float flat2 = x * x + y * y;
  float air0 = max(6.0, uRadius * 0.05);
  float beyond = ((uRadius + air0) / uRadius);
  beyond = beyond * beyond;
  float dither = bayer4(vec2(px, py));

  if (flat2 >= 1.0) {
    if (flat2 >= beyond) {
      gl_FragColor = spaceColor(vec2(px, py));
      return;
    }
    float away = (sqrt(flat2) - 1.0) * uRadius;
    float strength = max(0.0, (x * uSun.x + y * uSun.y) * 0.8 + uSun.z * 0.25 + 0.42) * (1.0 - away / air0) + dither * 0.4;
    if (strength <= 0.12) {
      gl_FragColor = spaceColor(vec2(px, py));
      return;
    }
    float airIdx = strength > 0.66 ? 1.0 : strength > 0.44 ? 2.0 : strength > 0.26 ? 3.0 : 4.0;
    gl_FragColor = vec4(pal(${COL_AIR.toFixed(1)} + airIdx, 0.0), 1.0);
    return;
  }

  float z = sqrt(max(0.0, 1.0 - flat2));
  float up = y * uCosLat + z * uSinLat;
  float front = z * uCosLat - y * uSinLat;

  float turn = (abs(x) + abs(front) < 1e-6) ? 0.0 : atan(x, front);
  float column = fract(turn * INV_TWO_PI + uHome) * GW;
  float outLen = sqrt(x * x + front * front);
  float tilt = atan(up, max(1e-6, outLen));
  float row = min(GH - 1.001, (0.5 - tilt * INV_PI) * GH);

  float day = x * uSun.x + y * uSun.y + z * uSun.z + dither * 0.09;
  float stepRow = day > 0.97 ? 4.0 : day > 0.26 ? 3.0 : day > 0.09 ? 2.0 : day > -0.1 ? 1.0 : 0.0;

  float sharp = uRadius * TWO_PI * INV_GW;
  float smoothFlag = sharp > 1.6 ? 1.0 : 0.0;

  float colI = floor(column);
  float rowI = floor(row);
  vec4 baseC = sampleBase(colI, rowI);
  vec4 clearC = sampleClear(colI, rowI);
  float ground = floor(baseC.r * 255.0 + 0.5);
  float relief = floor(baseC.g * 255.0 + 0.5);
  float offshore = floor(baseC.b * 255.0 + 0.5);
  float s = decodeInside(clearC);
  float cellPower = clearC.b;
  float cellFlare = clearC.a;

  float gA = 0.0; float gB = 0.0; float gC = 0.0; float gD = 0.0;
  vec4 bA = baseC; vec4 bB = baseC; vec4 bC = baseC; vec4 bD = baseC;
  float u = 0.0; float v = 0.0;
  bool needBaseCorners = (smoothFlag > 0.5) && (ground > 0.5 || offshore <= 3.5);
  bool needClearCorners = (s > -7.0) && (s < 4.5);
  if (needBaseCorners || needClearCorners) {
    float fc = column - 0.5;
    float fr = row - 0.5;
    float ci = floor(fc);
    float cj = clamp(floor(fr), 0.0, GH - 2.0);
    u = fc - ci;
    v = fr - cj;
    if (needBaseCorners) {
      bA = sampleBase(ci, cj);
      bB = sampleBase(ci + 1.0, cj);
      bC = sampleBase(ci, cj + 1.0);
      bD = sampleBase(ci + 1.0, cj + 1.0);
      gA = floor(bA.r * 255.0 + 0.5);
      gB = floor(bB.r * 255.0 + 0.5);
      gC = floor(bC.r * 255.0 + 0.5);
      gD = floor(bD.r * 255.0 + 0.5);
      offshore = mix(mix(bA.b, bB.b, u), mix(bC.b, bD.b, u), v) * 255.0;
    }
    if (needClearCorners) {
      float sA = decodeInside(sampleClear(ci, cj));
      float sB = decodeInside(sampleClear(ci + 1.0, cj));
      float sC = decodeInside(sampleClear(ci, cj + 1.0));
      float sD = decodeInside(sampleClear(ci + 1.0, cj + 1.0));
      s = mix(mix(sA, sB, u), mix(sC, sD, u), v);
    }
  }

  bool knownCoast = false;
  if (uHasCoast > 0.5 && sharp > 1.2) {
    float across = column - uCoastWin.x * GW;
    if (across < -GW * 0.5) across += GW;
    else if (across >= GW * 0.5) across -= GW;
    float ca = across * uCoastWin.y;
    float cb = row * uCoastWin.z + uCoastWin.w + 0.5;
    if (ca >= 0.5 && cb >= 0.5 && ca <= uCoastSize.x - 0.5 && cb <= uCoastSize.y - 0.5) {
      knownCoast = true;
      float landVal = texture2D(uCoast, vec2(ca / uCoastSize.x, cb / uCoastSize.y)).r * 255.0;
      if (landVal < 128.0) {
        ground = 0.0;
      } else if (ground < 0.5) {
        if (gA > 0.5) { ground = gA; relief = floor(bA.g * 255.0 + 0.5); }
        else if (gB > 0.5) { ground = gB; relief = floor(bB.g * 255.0 + 0.5); }
        else if (gC > 0.5) { ground = gC; relief = floor(bC.g * 255.0 + 0.5); }
        else if (gD > 0.5) { ground = gD; relief = floor(bD.g * 255.0 + 0.5); }
        else { ground = 4.0; }
      }
    }
  }

  if (!knownCoast && needBaseCorners) {
    bool aL = gA > 0.5; bool bL = gB > 0.5; bool cL = gC > 0.5; bool dL = gD > 0.5;
    if ((aL != bL) || (bL != cL) || (cL != dL)) {
      float wa = (1.0 - u) * (1.0 - v);
      float wb = u * (1.0 - v);
      float wc = (1.0 - u) * v;
      float wd = u * v;
      float landW = (aL ? wa : 0.0) + (bL ? wb : 0.0) + (cL ? wc : 0.0) + (dL ? wd : 0.0);
      if (landW <= 0.5) {
        ground = 0.0;
      } else if (ground < 0.5) {
        float mostW = -1.0;
        if (aL && wa > mostW) { mostW = wa; ground = gA; relief = floor(bA.g * 255.0 + 0.5); }
        if (bL && wb > mostW) { mostW = wb; ground = gB; relief = floor(bB.g * 255.0 + 0.5); }
        if (cL && wc > mostW) { mostW = wc; ground = gC; relief = floor(bC.g * 255.0 + 0.5); }
        if (dL && wd > mostW) { ground = gD; relief = floor(bD.g * 255.0 + 0.5); }
      }
    }
  }

  float d = s - LINE_V;
  if (uBare > 0.5) {
    d = 9.0;
  } else if (uHasOutbreak > 0.5) {
    float oy = clamp(floor(row * INV_GH * uOutbreakSize.y + dither), 0.0, uOutbreakSize.y - 1.0);
    float ox = clamp(floor(column * INV_GW * uOutbreakSize.x + dither), 0.0, uOutbreakSize.x - 1.0);
    float whenV = texture2D(uAux, vec2((ox + 0.5) / uOutbreakSize.x, (oy + 0.5) / uOutbreakSize.y)).r * 1.1;
    d = (whenV - uOutbreakNow + dither * 0.02) * 60.0;
  }

  vec3 tone;
  if (ground < 0.5) {
    tone = pal(depthOf(offshore, dither), stepRow);
  } else if (d > 0.0) {
    float gUse = ground;
    float rUse = relief;
    if (sharp > 1.2) {
      float bCol = floor(column + (hash2f(px, py, 12.0) - 0.5) * 1.1);
      float bRow = clamp(floor(row + (hash2f(px, py, 11.0) - 0.5) * 1.1), 0.0, GH - 1.0);
      vec4 otherB = sampleBase(bCol, bRow);
      float oG = floor(otherB.r * 255.0 + 0.5);
      if (oG > 0.5) { gUse = oG; rUse = floor(otherB.g * 255.0 + 0.5); }
    }
    tone = pal(${LAND.toFixed(1)} + (gUse - 1.0) * 3.0 + heightOf(rUse), stepRow);
  } else {
    float acrossW = column;
    float downW = row;
    if (row < NORTH || row > SOUTH) {
      float offP = row < NORTH ? row : GH - row;
      float wayP = column * INV_GW * TWO_PI;
      acrossW = offP * cos(wayP);
      downW = offP * sin(wayP);
    }
    vec2 wUv1 = vec2((floor(acrossW * uDense) + 0.5) * INV_WEAVE, (floor(downW * uDense) + 0.5) * INV_WEAVE);
    vec2 wUv2 = vec2((floor(acrossW * uDense * 2.0) + 0.5) * INV_WEAVE, (floor(downW * uDense * 2.0) + 0.5) * INV_WEAVE);
    float coarse = uFiner < 1.0 ? floor(texture2D(uWeave, wUv1).r * 255.0 + 0.5) : -1.0;
    float nextW = uFiner > 0.0 ? floor(texture2D(uWeave, wUv2).r * 255.0 + 0.5) : -1.0;
    vec3 oneC = coarse >= 0.0 ? pal(${BRAMBLE.toFixed(1)} + coarse, stepRow) : vec3(0.0);
    vec3 twoC = nextW >= 0.0 ? pal(${BRAMBLE.toFixed(1)} + nextW, stepRow) : vec3(0.0);
    if (uThrough > 0.0 && ((coarse >= 0.0 && coarse < 2.0) || (nextW >= 0.0 && nextW < 2.0))) {
      float bCol = floor(column + (hash2f(px, py, 12.0) - 0.5) * 1.1);
      float bRow = clamp(floor(row + (hash2f(px, py, 11.0) - 0.5) * 1.1), 0.0, GH - 1.0);
      vec4 otherB = sampleBase(bCol, bRow);
      float oG = floor(otherB.r * 255.0 + 0.5);
      float uG = oG > 0.5 ? oG : ground;
      float uR = oG > 0.5 ? floor(otherB.g * 255.0 + 0.5) : relief;
      float paleIdx = (uG - 1.0) * 3.0 + (uR > 150.0 ? 2.0 : uR > 80.0 ? 1.0 : 0.0);
      vec3 paleCol = pal(${COL_PALE.toFixed(1)} + paleIdx, 0.0);
      if (coarse >= 0.0 && coarse < 2.0) oneC = mix(oneC, paleCol, uThrough);
      if (nextW >= 0.0 && nextW < 2.0) twoC = mix(twoC, paleCol, uThrough);
    }
    tone = nextW < 0.0 ? oneC : (coarse < 0.0 ? twoC : mix(oneC, twoC, uFiner));
  }

  if (ground > 0.5 && (uBare > 0.5 || d < -1.0) && uTongueCount > 0.5 && uTint > 0.0) {
    vec4 tReach = texture2D(uTongues, vec2((colI + 0.5) * INV_GW, (rowI + 0.5) * INV_GH));
    float mostT = 0.0;
    vec3 inkT = vec3(0.0);
    if (uTongueMode > 0.5) {
      if (tReach.a > 0.0) {
        mostT = tReach.a * (0.62 + 0.76 * hash2f(px, py, 21.0));
        inkT = tReach.rgb;
      }
    } else {
      if (tReach.r > 0.0) {
        float m0 = tReach.r * (0.62 + 0.76 * hash2f(px, py, 21.0));
        if (m0 > mostT) { mostT = m0; inkT = uTongueColor0; }
      }
      if (uTongueCount > 1.5 && tReach.g > 0.0) {
        float m1 = tReach.g * (0.62 + 0.76 * hash2f(px, py, 22.0));
        if (m1 > mostT) { mostT = m1; inkT = uTongueColor1; }
      }
      if (uTongueCount > 2.5 && tReach.b > 0.0) {
        float m2 = tReach.b * (0.62 + 0.76 * hash2f(px, py, 23.0));
        if (m2 > mostT) { mostT = m2; inkT = uTongueColor2; }
      }
      if (uTongueCount > 3.5 && tReach.a > 0.0) {
        float m3 = tReach.a * (0.62 + 0.76 * hash2f(px, py, 24.0));
        if (m3 > mostT) { mostT = m3; inkT = uTongueColor3; }
      }
    }
    if (mostT > 0.04) {
      float kT = min(0.86, 0.34 + mostT * 0.62) * (stepRow < 2.0 ? 0.72 : 1.0) * uTint;
      tone = mix(tone, inkT, kT);
    }
  }

  if (uHasOutbreak > 0.5 && ground > 0.5 && d > -2.2 && d <= 0.0) {
    tone = mix(tone, pal(${COL_OUTBREAK.toFixed(1)} + (d > -1.1 ? 1.0 : 0.0), 0.0), 0.75);
  }

  float cloudyLevel = 0.0;
  if (uHasWeather > 0.5 && uClouds > 0.0 && (uBare > 0.5 || uHasOutbreak > 0.5 || s <= -7.0)) {
    vec2 wUv = vec2(column * INV_GW, clamp(row * INV_GH, 0.0, 0.9999));
    float muchC = texture2D(uWeather, wUv).r * 255.0;
    if (muchC * 0.5 + dither > 0.45) {
      cloudyLevel = max(1.0, floor(muchC + 0.5));
      vec3 cloudCol = pal(${COL_CLOUD.toFixed(1)} + (muchC > 2.5 ? 0.0 : 1.0), stepRow);
      tone = mix(tone, cloudCol, uClouds * min(1.0, 0.3 + muchC * 0.25));
    }
  }

  if (uStormCount > 0.5 && uClouds > 0.0) {
    vec2 pxpy = vec2(px, py);
    float lit = stormGlow(pxpy, uStorm0, uStormSeedsA.x);
    if (uStormCount > 1.5) lit = max(lit, stormGlow(pxpy, uStorm1, uStormSeedsA.y));
    if (uStormCount > 2.5) lit = max(lit, stormGlow(pxpy, uStorm2, uStormSeedsA.z));
    if (uStormCount > 3.5) lit = max(lit, stormGlow(pxpy, uStorm3, uStormSeedsA.w));
    if (uStormCount > 4.5) lit = max(lit, stormGlow(pxpy, uStorm4, uStormSeedsB.x));
    if (uStormCount > 5.5) lit = max(lit, stormGlow(pxpy, uStorm5, uStormSeedsB.y));
    if (lit > 0.03) {
      float insideCloud = cloudyLevel > 2.5 ? 0.56 : cloudyLevel > 1.5 ? 0.46 : cloudyLevel > 0.5 ? 0.34 : 0.1 + 0.16 * valueNoise2(pxpy / 9.0, 91.0);
      float byNight = stepRow < 0.5 ? 1.0 : stepRow < 1.5 ? 0.9 : stepRow < 2.5 ? 0.6 : stepRow < 3.5 ? 0.38 : 0.34;
      float kL = min(1.0, max(0.0, lit + dither * 0.16) * insideCloud * byNight * min(1.0, uClouds * 3.0));
      tone = mix(tone, vec3(0.902, 0.925, 1.0), kL);
    }
  }

  float hazy = 0.0;
  if (z < 0.34) {
    float haze = (0.34 - z) * 1.9 * max(0.0, day * 0.9 + 0.3) + dither * 0.14;
    if (haze > 0.1) {
      hazy = min(0.6, haze);
      tone = mix(tone, pal(${COL_AIR.toFixed(1)} + (haze > 0.42 ? 0.0 : 1.0), 0.0), hazy);
    }
  }

  if (uHasOutbreak < 0.5 && uBare < 0.5 && d < 3.0 && d > -2.4) {
    float offR = abs(d);
    float wetR = (ground > 0.5 ? 1.0 : 0.4) * (1.0 - hazy);
    float rimBase = 0.0;
    if (offR < uThick) rimBase = 1.15;
    else if (d > 0.0) {
      float f = 1.0 - (offR - uThick) * 0.5;
      if (f > 0.0) rimBase = 0.8 * f * sqrt(f);
    } else {
      float f = 1.0 - (offR - uThick) / 1.4;
      if (f > 0.0) rimBase = 0.7 * f * sqrt(f);
    }
    float shineR = rimBase * cellPower * wetR;
    float flareR = cellFlare * 0.4 * max(0.0, 1.0 - offR / 2.4) * wetR;
    if (shineR + flareR > 0.01) {
      float lightR = shineR * (0.86 + 0.16 * sin((px + py * 0.7) / 18.0 - uClock * 2.4)) + flareR;
      float levelR = min(4.0, floor(lightR * 4.0 + dither + 0.45));
      if (levelR >= 1.0) {
        float gBlend = levelR < 1.5 ? 0.34 : levelR < 2.5 ? 0.6 : levelR < 3.5 ? 0.8 : 0.95;
        tone = mix(tone, pal(${COL_GOLD.toFixed(1)} + levelR - 1.0, 0.0), gBlend);
      }
    }
  }

  gl_FragColor = vec4(tone, 1.0);
}
`

function writeColor(buf: Uint8Array, idx: number, c: Color): void {
  buf[idx] = c & 255
  buf[idx + 1] = (c >>> 8) & 255
  buf[idx + 2] = (c >>> 16) & 255
  buf[idx + 3] = 255
}

function colorVec3(c: Color): readonly [number, number, number] {
  return [(c & 255) / 255, ((c >>> 8) & 255) / 255, ((c >>> 16) & 255) / 255]
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): { shader: WebGLShader | null; log: string | null } {
  const shader = gl.createShader(type)
  if (!shader) return { shader: null, log: 'createShader returned null' }
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = typeof gl.getShaderInfoLog === 'function' ? gl.getShaderInfoLog(shader) : null
    gl.deleteShader(shader)
    return { shader: null, log: info || 'shader compile failed' }
  }
  return { shader, log: null }
}

/** Tests compiling and linking the globe WebGL 1.0 shader on an existing context without allocating large textures. */
export function testGlobeShader(gl: WebGLRenderingContext): string | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
  if (!vs.shader) return `vertex: ${vs.log}`
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
  if (!fs.shader) {
    gl.deleteShader(vs.shader)
    return `fragment: ${fs.log}`
  }
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vs.shader)
    gl.deleteShader(fs.shader)
    return 'createProgram returned null'
  }
  gl.attachShader(program, vs.shader)
  gl.attachShader(program, fs.shader)
  gl.linkProgram(program)
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS)
  const linkLog = !linked && typeof gl.getProgramInfoLog === 'function' ? gl.getProgramInfoLog(program) : null
  gl.deleteShader(vs.shader)
  gl.deleteShader(fs.shader)
  gl.deleteProgram(program)
  return linked ? null : `link: ${linkLog || 'program link failed'}`
}

function makeTexture(gl: WebGLRenderingContext, linear = false, repeat = false): WebGLTexture | null {
  const tex = gl.createTexture()
  if (!tex) return null
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  return tex
}

export interface GlobeGLDrawArgs {
  picture: GlobeInPicture
  clock: number
  clouds: number
  sun: { x: number; y: number; front: number }
  tint: number
  bare: boolean
  alone: boolean
  sky: Uint32Array | null
  skyUpdated: boolean
  weather: CloudCover | null
  storms: readonly ActiveStorm[]
  coast: Coast | null
  tongues: readonly LitTongue[]
  outbreak: Outbreak | null
}

export class GlobeGL {
  readonly canvas: HTMLCanvasElement
  private readonly gl: WebGLRenderingContext
  private readonly program: WebGLProgram
  private readonly u: Record<string, WebGLUniformLocation | null>
  private readonly texBase: WebGLTexture
  private readonly texClear: WebGLTexture
  private readonly texPalette: WebGLTexture
  private readonly texWeave: WebGLTexture
  private readonly texTongues: WebGLTexture
  private readonly texWeather: WebGLTexture
  private readonly texCoast: WebGLTexture
  private readonly texAux: WebGLTexture
  private clearInitialized = false
  private checkedDrawError = false
  private lost = false
  private wide = 0
  private tall = 0
  private uploadedWeather: CloudCover | null = null
  private uploadedCoast: Coast | null = null
  private uploadedTongues: readonly LitTongue[] | null = null
  private uploadedTongueMode = 0
  private uploadedOutbreak: Outbreak | null = null
  private uploadedSkyRef: Uint32Array | null = null
  private uploadedSkyW = 0
  private uploadedSkyH = 0
  private weatherSoft = false

  static create(cells: GlobeCells): GlobeGL | null {
    const canvas = document.createElement('canvas')
    let gl: WebGLRenderingContext | null = null
    try {
      gl = canvas.getContext('webgl', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
      }) as WebGLRenderingContext | null
    } catch {
      return null
    }
    if (!gl || typeof gl.createProgram !== 'function') {
      noteWebGLStatus({ shaderCompiled: false, error: 'WebGL 1.0 context unavailable' })
      noteRenderEvent('gpu_init_failed', { reason: 'no_context' })
      return null
    }
    const debugInfo = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_debug_renderer_info') : null
    const renderer = typeof gl.getParameter === 'function' ? String(debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? '') || null : null
    const vendor = typeof gl.getParameter === 'function' ? String(debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR) ?? '') || null : null
    const version = typeof gl.getParameter === 'function' ? String(gl.getParameter(gl.VERSION) ?? '') || null : null
    const maxTextureSize = typeof gl.getParameter === 'function' ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || null : null
    const maxTextureUnits = typeof gl.getParameter === 'function' ? Number(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)) || null : null
    if (maxTextureSize !== null && maxTextureSize < GW) {
      const error = `MAX_TEXTURE_SIZE (${maxTextureSize}) < ${GW}`
      noteWebGLStatus({ renderer, vendor, version, maxTextureSize, maxTextureUnits, shaderCompiled: false, error })
      noteRenderEvent('gpu_init_failed', { reason: error })
      return null
    }
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
    if (!vs.shader || !fs.shader) {
      if (vs.shader) gl.deleteShader(vs.shader)
      if (fs.shader) gl.deleteShader(fs.shader)
      const error = vs.log ? `vertex: ${vs.log}` : `fragment: ${fs.log}`
      noteWebGLStatus({ renderer, vendor, version, maxTextureSize, maxTextureUnits, shaderCompiled: false, error })
      noteRenderEvent('gpu_init_failed', { reason: error })
      return null
    }
    const program = gl.createProgram()
    if (!program) {
      gl.deleteShader(vs.shader)
      gl.deleteShader(fs.shader)
      return null
    }
    gl.attachShader(program, vs.shader)
    gl.attachShader(program, fs.shader)
    gl.linkProgram(program)
    gl.deleteShader(vs.shader)
    gl.deleteShader(fs.shader)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = typeof gl.getProgramInfoLog === 'function' ? gl.getProgramInfoLog(program) : null
      const error = `link: ${info || 'program link failed'}`
      gl.deleteProgram(program)
      noteWebGLStatus({ renderer, vendor, version, maxTextureSize, maxTextureUnits, shaderCompiled: false, error })
      noteRenderEvent('gpu_init_failed', { reason: error })
      return null
    }
    const texBase = makeTexture(gl, false, false)
    const texClear = makeTexture(gl, false, false)
    const texPalette = makeTexture(gl, false, false)
    const texWeave = makeTexture(gl, false, true)
    const texTongues = makeTexture(gl, false, false)
    const texWeather = makeTexture(gl, false, false)
    const texCoast = makeTexture(gl, true, false)
    const texAux = makeTexture(gl, false, false)
    if (!texBase || !texClear || !texPalette || !texWeave || !texTongues || !texWeather || !texCoast || !texAux) {
      gl.deleteProgram(program)
      noteWebGLStatus({ renderer, vendor, version, maxTextureSize, maxTextureUnits, shaderCompiled: false, error: 'createTexture returned null' })
      noteRenderEvent('gpu_init_failed', { reason: 'texture_alloc' })
      return null
    }
    noteWebGLStatus({ renderer, vendor, version, maxTextureSize, maxTextureUnits, shaderCompiled: true, error: null })
    noteRenderEvent('gpu_init_ok', { renderer, maxTextureSize })
    return new GlobeGL(canvas, gl, program, { texBase, texClear, texPalette, texWeave, texTongues, texWeather, texCoast, texAux }, cells)
  }

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGLRenderingContext,
    program: WebGLProgram,
    textures: {
      texBase: WebGLTexture; texClear: WebGLTexture; texPalette: WebGLTexture; texWeave: WebGLTexture
      texTongues: WebGLTexture; texWeather: WebGLTexture; texCoast: WebGLTexture; texAux: WebGLTexture
    },
    cells: GlobeCells,
  ) {
    this.canvas = canvas
    this.gl = gl
    this.program = program
    this.texBase = textures.texBase
    this.texClear = textures.texClear
    this.texPalette = textures.texPalette
    this.texWeave = textures.texWeave
    this.texTongues = textures.texTongues
    this.texWeather = textures.texWeather
    this.texCoast = textures.texCoast
    this.texAux = textures.texAux

    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.lost = true
      noteWebGLStatus({ contextLost: true, error: 'webglcontextlost' })
      noteRenderEvent('gpu_context_lost')
    })

    gl.useProgram(program)
    const vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const names = [
      'uBase', 'uClear', 'uPalette', 'uWeave', 'uTongues', 'uWeather', 'uCoast', 'uAux',
      'uSize', 'uCenter', 'uRadius', 'uSinLat', 'uCosLat', 'uHome', 'uSun', 'uClock',
      'uClouds', 'uTint', 'uBare', 'uAlone', 'uHasSky', 'uHasWeather', 'uSoftWeather',
      'uWeatherSize', 'uHasCoast', 'uCoastWin', 'uCoastSize', 'uHasOutbreak', 'uOutbreakNow',
      'uOutbreakSize', 'uTongueCount', 'uTongueMode', 'uTongueColor0', 'uTongueColor1',
      'uTongueColor2', 'uTongueColor3', 'uStormCount', 'uStorm0', 'uStorm1', 'uStorm2',
      'uStorm3', 'uStorm4', 'uStorm5', 'uStormSeedsA', 'uStormSeedsB', 'uDense', 'uFiner',
      'uThrough', 'uThick',
    ]
    this.u = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]))
    gl.uniform1i(this.u.uBase, 0)
    gl.uniform1i(this.u.uClear, 1)
    gl.uniform1i(this.u.uPalette, 2)
    gl.uniform1i(this.u.uWeave, 3)
    gl.uniform1i(this.u.uTongues, 4)
    gl.uniform1i(this.u.uWeather, 5)
    gl.uniform1i(this.u.uCoast, 6)
    gl.uniform1i(this.u.uAux, 7)

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.uploadStatic(cells)
    this.uploadClear(cells, [])
  }

  get available(): boolean { return !this.lost && !this.gl.isContextLost() }
  get bytes(): number { return bytesIn(this.canvas) }

  private uploadStatic(cells: GlobeCells): void {
    const { gl } = this
    // 1. Base globe terrain (GW x GH RGBA8)
    const baseData = new Uint8Array(GW * GH * 4)
    const raw = cells.cells
    for (let n = 0; n < raw.length; n += 1) {
      const c = raw[n], o = n * 4
      baseData[o] = c & 15
      baseData[o + 1] = (c >>> RELIEF) & 255
      baseData[o + 2] = (c >>> OFFSHORE) & 255
      baseData[o + 3] = 255
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.texBase)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, baseData)

    // 2. Palette (128 x 5 RGBA8)
    const palData = new Uint8Array(PAL_W * PAL_H * 4)
    for (let step = 0; step < 5; step += 1) {
      const row = step * PAL_W * 4
      const tones = STEPS[step]
      for (let i = 0; i < tones.length; i += 1) writeColor(palData, row + i * 4, tones[i])
      for (let k = 0; k < PALE.length; k += 1) {
        for (let r = 0; r < 3; r += 1) writeColor(palData, row + (COL_PALE + k * 3 + r) * 4, PALE[k][r])
      }
      for (let c = 0; c < 3; c += 1) writeColor(palData, row + (COL_CLOUD + c) * 4, CLOUD[step][c])
      for (let a = 0; a < 5; a += 1) writeColor(palData, row + (COL_AIR + a) * 4, GLOBE.air[a])
      for (let g = 0; g < 4; g += 1) writeColor(palData, row + (COL_GOLD + g) * 4, GOLD_RIM[g])
      writeColor(palData, row + COL_OUTBREAK * 4, TONES[BRAMBLE + 2])
      writeColor(palData, row + (COL_OUTBREAK + 1) * 4, TONES[BRAMBLE + 3])
    }
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PAL_W, PAL_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, palData)

    // 3. Bramble weave (512 x 512 LUMINANCE)
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, this.texWeave)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, WEAVE, WEAVE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, weave)

    // 4. Dummy 1x1 textures for optional layers
    const zero4 = new Uint8Array([0, 0, 0, 0])
    const zero1 = new Uint8Array([0])
    gl.activeTexture(gl.TEXTURE4)
    gl.bindTexture(gl.TEXTURE_2D, this.texTongues)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, zero4)
    gl.activeTexture(gl.TEXTURE5)
    gl.bindTexture(gl.TEXTURE_2D, this.texWeather)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, zero1)
    gl.activeTexture(gl.TEXTURE6)
    gl.bindTexture(gl.TEXTURE_2D, this.texCoast)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, zero1)
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, this.texAux)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, zero4)
  }

  uploadClear(cells: GlobeCells, discs: readonly GlobeDisc[], full = false): void {
    if (!this.available) return
    const { gl } = this
    const raw = cells.cells, owners = cells.owner
    const powers = discs.map(d => Math.min(255, Math.round((0.1 + 0.9 * d.power ** 0.8) * 255)))
    const flares = discs.map(d => Math.min(255, Math.round(Math.max(0, d.flare) * 255)))
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.texClear)

    if (!this.clearInitialized || full || typeof gl.texSubImage2D !== 'function') {
      this.clearInitialized = true
      if (discs.length === 0) {
        // Initialize zeroed GPU texture without retaining an 11.5 MB JS scratch buffer.
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        return
      }
      const scratch = new Uint8Array(GW * GH * 4)
      for (let n = 0; n < raw.length; n += 1) {
        const inside = raw[n] >>> INSIDE
        if (inside === 0) continue
        const o = n * 4, who = owners[n]
        scratch[o] = inside >>> 4
        scratch[o + 1] = (inside & 15) * 17
        scratch[o + 2] = powers[who] ?? 255
        scratch[o + 3] = flares[who] ?? 0
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, scratch)
      return
    }

    const rect = cells.dirtyRect
    if (!rect) return
    const [minX, minY, maxX, maxY] = rect
    const rw = maxX - minX + 1, rh = maxY - minY + 1
    const sub = new Uint8Array(rw * rh * 4)
    for (let y = 0; y < rh; y += 1) {
      const rowOff = (minY + y) * GW + minX
      const outRow = y * rw * 4
      for (let x = 0; x < rw; x += 1) {
        const n = rowOff + x
        const inside = raw[n] >>> INSIDE
        if (inside === 0) continue
        const o = outRow + x * 4, who = owners[n]
        sub[o] = inside >>> 4
        sub[o + 1] = (inside & 15) * 17
        sub[o + 2] = powers[who] ?? 255
        sub[o + 3] = flares[who] ?? 0
      }
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, minX, minY, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, sub)
  }

  paint(args: GlobeGLDrawArgs): void {
    const { gl, u } = this
    const { picture: { width, height, cx, cy, radius, eye }, clock, clouds, sun, tint, bare, alone, sky, skyUpdated, weather, storms, coast, tongues, outbreak } = args
    if (width !== this.wide || height !== this.tall) {
      this.wide = this.canvas.width = width
      this.tall = this.canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.useProgram(this.program)

    // Sync optional textures only when their source object changes; temporary buffers are GC'd immediately.
    if (tongues !== this.uploadedTongues) {
      this.uploadedTongues = tongues
      const count = tongues.length
      if (count > 0 && count <= 4) {
        this.uploadedTongueMode = 0
        const buf = new Uint8Array(GW * GH * 4)
        for (let t = 0; t < count; t += 1) {
          const reach = tongues[t].reach
          for (let n = 0; n < reach.length; n += 1) buf[n * 4 + t] = reach[n]
        }
        gl.activeTexture(gl.TEXTURE4)
        gl.bindTexture(gl.TEXTURE_2D, this.texTongues)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, buf)
      } else if (count > 4) {
        // Pack winning language (R, G, B, reach) per cell so any number of languages works on GPU.
        this.uploadedTongueMode = 1
        const buf = new Uint8Array(GW * GH * 4)
        for (let n = 0; n < GW * GH; n += 1) {
          let best = 0, bestInk = 0
          for (let t = 0; t < count; t += 1) {
            const v = tongues[t].reach[n]
            if (v > best) { best = v; bestInk = tongues[t].ink }
          }
          if (best > 0) {
            const o = n * 4
            buf[o] = bestInk & 255
            buf[o + 1] = (bestInk >>> 8) & 255
            buf[o + 2] = (bestInk >>> 16) & 255
            buf[o + 3] = best
          }
        }
        gl.activeTexture(gl.TEXTURE4)
        gl.bindTexture(gl.TEXTURE_2D, this.texTongues)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, buf)
      }
    }

    const softWeather = weather !== null && radius * Math.PI * 2 / weather.width > 1.5
    if (weather !== this.uploadedWeather) {
      this.uploadedWeather = weather
      if (weather) {
        gl.activeTexture(gl.TEXTURE5)
        gl.bindTexture(gl.TEXTURE_2D, this.texWeather)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, weather.width, weather.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, weather.cover)
      }
    }
    if (weather && softWeather !== this.weatherSoft) {
      this.weatherSoft = softWeather
      gl.activeTexture(gl.TEXTURE5)
      gl.bindTexture(gl.TEXTURE_2D, this.texWeather)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, softWeather ? gl.LINEAR : gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, softWeather ? gl.LINEAR : gl.NEAREST)
    }

    if (coast !== this.uploadedCoast) {
      this.uploadedCoast = coast
      if (coast) {
        gl.activeTexture(gl.TEXTURE6)
        gl.bindTexture(gl.TEXTURE_2D, this.texCoast)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, coast.window.width, coast.window.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, coast.land)
      }
    }

    const useOutbreak = outbreak !== null
    const useSky = !useOutbreak && sky !== null
    if (useOutbreak) {
      if (outbreak !== this.uploadedOutbreak) {
        this.uploadedOutbreak = outbreak
        this.uploadedSkyRef = null
        const len = outbreak.width * outbreak.height
        const data = new Uint8Array(len)
        for (let i = 0; i < len; i += 1) data[i] = Math.max(0, Math.min(255, Math.round(outbreak.when[i] / 1.1 * 255)))
        gl.activeTexture(gl.TEXTURE7)
        gl.bindTexture(gl.TEXTURE_2D, this.texAux)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, outbreak.width, outbreak.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data)
      }
    } else if (useSky && (skyUpdated || sky !== this.uploadedSkyRef || width !== this.uploadedSkyW || height !== this.uploadedSkyH)) {
      this.uploadedSkyRef = sky
      this.uploadedSkyW = width
      this.uploadedSkyH = height
      this.uploadedOutbreak = null
      const bytes = new Uint8Array(sky.buffer, sky.byteOffset, width * height * 4)
      gl.activeTexture(gl.TEXTURE7)
      gl.bindTexture(gl.TEXTURE_2D, this.texAux)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    }

    const rad = Math.PI / 180
    const home = (eye.lon + 180) / 360 - Math.floor((eye.lon + 180) / 360)
    const sharp = radius * Math.PI * 2 / GW, near = sharp / 2
    const steps = Math.max(0, Math.log2(near / 1.2)), dense = 2 * 2 ** Math.floor(steps), finer = steps === 0 ? 0 : coming(steps % 1, 0.25, 0.75)
    const through = Math.max(0, Math.min(0.85, (near - 1) / 2.2))
    const thick = Math.max(0.55, 2.1 / (radius * KM / 6371))

    gl.uniform2f(u.uSize, width, height)
    gl.uniform2f(u.uCenter, cx, cy)
    gl.uniform1f(u.uRadius, radius)
    gl.uniform1f(u.uSinLat, Math.sin(eye.lat * rad))
    gl.uniform1f(u.uCosLat, Math.cos(eye.lat * rad))
    gl.uniform1f(u.uHome, home)
    gl.uniform3f(u.uSun, sun.x, -sun.y, sun.front)
    gl.uniform1f(u.uClock, clock)
    gl.uniform1f(u.uClouds, clouds)
    gl.uniform1f(u.uTint, tint)
    gl.uniform1f(u.uBare, bare ? 1 : 0)
    gl.uniform1f(u.uAlone, alone ? 1 : 0)
    gl.uniform1f(u.uHasSky, useSky ? 1 : 0)
    gl.uniform1f(u.uHasWeather, weather ? 1 : 0)
    gl.uniform1f(u.uSoftWeather, softWeather ? 1 : 0)
    gl.uniform2f(u.uWeatherSize, weather?.width ?? 1, weather?.height ?? 1)

    if (coast) {
      const shores = coast.window
      const shoresFrom = (shores.west + 180) / 360 - Math.floor((shores.west + 180) / 360)
      gl.uniform1f(u.uHasCoast, 1)
      gl.uniform4f(u.uCoastWin, shoresFrom, 360 / GW / shores.across, 180 / GH / shores.down, (shores.north - 90) / shores.down - 0.5)
      gl.uniform2f(u.uCoastSize, shores.width, shores.height)
    } else {
      gl.uniform1f(u.uHasCoast, 0)
      gl.uniform4f(u.uCoastWin, 0, 1, 1, 0)
      gl.uniform2f(u.uCoastSize, 1, 1)
    }

    gl.uniform1f(u.uHasOutbreak, useOutbreak ? 1 : 0)
    gl.uniform1f(u.uOutbreakNow, outbreak?.now ?? 0)
    gl.uniform2f(u.uOutbreakSize, outbreak?.width ?? 1, outbreak?.height ?? 1)

    const tCount = tongues.length
    gl.uniform1f(u.uTongueCount, tCount)
    gl.uniform1f(u.uTongueMode, this.uploadedTongueMode)
    for (let t = 0; t < 4; t += 1) {
      const [r, g, b] = t < tCount && this.uploadedTongueMode === 0 ? colorVec3(tongues[t].ink) : [0, 0, 0]
      gl.uniform3f(u[`uTongueColor${t}`], r, g, b)
    }

    const sCount = Math.min(6, storms.length)
    gl.uniform1f(u.uStormCount, sCount)
    for (let s = 0; s < 6; s += 1) {
      const st = s < sCount ? storms[s] : null
      gl.uniform4f(u[`uStorm${s}`], st?.x ?? 0, st?.y ?? 0, st?.reach ?? 1, st?.much ?? 0)
    }
    gl.uniform4f(u.uStormSeedsA, storms[0]?.nth ?? 0, storms[1]?.nth ?? 0, storms[2]?.nth ?? 0, storms[3]?.nth ?? 0)
    gl.uniform2f(u.uStormSeedsB, storms[4]?.nth ?? 0, storms[5]?.nth ?? 0)

    gl.uniform1f(u.uDense, dense)
    gl.uniform1f(u.uFiner, finer)
    gl.uniform1f(u.uThrough, through)
    gl.uniform1f(u.uThick, thick)

    gl.drawArrays(gl.TRIANGLES, 0, 3)

    if (!this.checkedDrawError && typeof gl.getError === 'function') {
      this.checkedDrawError = true
      const err = gl.getError()
      if (err !== 0) {
        this.lost = true
        noteWebGLStatus({ error: `drawArrays gl.getError()=${err}` })
        noteRenderEvent('gpu_draw_error', { err })
      }
    }
  }

  rest(): void {
    this.wide = this.tall = 0
    this.uploadedSkyRef = null
    letGo(this.canvas)
  }
}
