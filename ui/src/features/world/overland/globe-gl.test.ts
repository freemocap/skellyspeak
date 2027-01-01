// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import { resetRenderPerf, setGlobeRendererPreference } from '../../../platform/diagnostics/render-perf'
import { GlobeCells } from './globe-cells'
import { GlobeGL } from './globe-gl'
import { GlobePainter } from './globe-painter'

function makeGlobe(): Globe {
  const ground = new Uint8Array(GW * GH)
  const relief = new Uint8Array(GW * GH)
  const offshore = new Uint8Array(GW * GH)
  const river = new Uint8Array(GW * GH)
  for (let n = 0; n < GW * GH; n += 1) {
    ground[n] = (n % 3 === 0) ? 4 : 0
    relief[n] = (n * 7) & 255
    offshore[n] = ground[n] ? 0 : 12
  }
  return { width: GW, height: GH, ground, relief, offshore, river }
}

function makeMockWebGL() {
  let lost = false
  const calls = { drawArrays: 0, texImage2D: 0, uniforms: 0 }
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    TEXTURE_2D: 0x0de1,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    TEXTURE2: 0x84c2,
    TEXTURE3: 0x84c3,
    TEXTURE4: 0x84c4,
    TEXTURE5: 0x84c5,
    TEXTURE6: 0x84c6,
    TEXTURE7: 0x84c7,
    RGBA: 0x1908,
    LUMINANCE: 0x1909,
    UNSIGNED_BYTE: 0x1401,
    UNPACK_ALIGNMENT: 0x0cf5,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    deleteShader: () => {},
    createProgram: () => ({}),
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    deleteProgram: () => {},
    useProgram: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    getAttribLocation: () => 0,
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    getUniformLocation: (_p: unknown, name: string) => ({ name }),
    createTexture: () => ({}),
    activeTexture: () => {},
    bindTexture: () => {},
    texParameteri: () => {},
    pixelStorei: () => {},
    texImage2D: () => { calls.texImage2D += 1 },
    texSubImage2D: () => { calls.texImage2D += 1 },
    viewport: () => {},
    getError: () => 0,
    uniform1i: () => { calls.uniforms += 1 },
    uniform1f: () => { calls.uniforms += 1 },
    uniform2f: () => { calls.uniforms += 1 },
    uniform3f: () => { calls.uniforms += 1 },
    uniform4f: () => { calls.uniforms += 1 },
    drawArrays: () => { calls.drawArrays += 1 },
    isContextLost: () => lost,
    setLost: (v: boolean) => { lost = v },
  }
  return { gl, calls }
}

beforeEach(() => { localStorage.clear(); resetRenderPerf() })
afterEach(() => { localStorage.clear(); resetRenderPerf(); vi.restoreAllMocks() })

describe('GlobeGL WebGL 1 backend', () => {
  it('uses WebGL by default and honors explicit CPU preference', () => {
    setGlobeRendererPreference('cpu')
    const { gl, calls } = makeMockWebGL()
    const put2d = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => {
      if (kind === 'webgl') return gl as unknown as WebGLRenderingContext
      return {
        createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: put2d,
      } as unknown as CanvasRenderingContext2D
    }) as typeof HTMLCanvasElement.prototype.getContext)

    const painter = new GlobePainter(makeGlobe())
    const pic = { eye: { lat: 18, lon: -96 }, radius: 180, width: 320, height: 200, cx: 160, cy: 100 }
    painter.paint(pic, 0, 0.4)
    expect(calls.drawArrays).toBe(0)
    expect(put2d).toHaveBeenCalledTimes(1)
  })

  it('returns null cleanly when WebGL is unavailable', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const cells = new GlobeCells(makeGlobe())
    expect(GlobeGL.create(cells)).toBeNull()
  })

  it('draws on the GPU by default (including lightning and >4 tongues), skips stationary redraws, and paints both CPU halves cleanly on fallback', () => {
    const { gl, calls } = makeMockWebGL()
    let lastImage: ImageData | null = null
    const put2d = vi.fn((img: ImageData) => { lastImage = img })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => {
      if (kind === 'webgl') return gl as unknown as WebGLRenderingContext
      return {
        createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: put2d,
      } as unknown as CanvasRenderingContext2D
    }) as typeof HTMLCanvasElement.prototype.getContext)

    const painter = new GlobePainter(makeGlobe())
    painter.moment = new Date('2026-12-27T12:00:00Z')
    painter.lay([{ lat: 18, lon: -96, r: 8, power: 1, flare: 0 }])
    painter.thunder = [{ x: 0, y: 0, z: 1, often: 1 }]
    const pic = { eye: { lat: 18, lon: -96 }, radius: 180, width: 320, height: 200, cx: 160, cy: 100 }

    // First frame uses WebGL by default even with live lightning and zero CPU putImageData.
    painter.paint(pic, 0, 0.4)
    expect(calls.drawArrays).toBe(1)
    expect(put2d).not.toHaveBeenCalled()
    expect(painter.unfinished).toBe(false)

    // Stationary frame without active lightning skips GPU drawArrays entirely.
    painter.thunder = []
    painter.paint(pic, 0, 0.4)
    const afterClearStorm = calls.drawArrays
    painter.paint(pic, 0, 0.4)
    expect(calls.drawArrays).toBe(afterClearStorm)

    // Spinning frame draws via WebGL without uploading static textures again.
    const uploadsBefore = calls.texImage2D
    painter.paint({ ...pic, eye: { lat: 18, lon: -95 } }, 0.05, 0.4)
    expect(calls.drawArrays).toBe(afterClearStorm + 1)
    // Only uSky uploads when spinning (at most 1 texImage2D call, not all 8).
    expect(calls.texImage2D - uploadsBefore).toBeLessThanOrEqual(1)

    // WebGL context loss (with whole=false and same size!) must paint BOTH halves so no checkerboard holes appear.
    gl.setLost(true)
    painter.paint({ ...pic, eye: { lat: 18, lon: -95 } }, 0.1, 0.4, false)
    expect(put2d).toHaveBeenCalled()
    expect(painter.unfinished).toBe(false)
    // Center pixel and its immediate neighbor must both be opaque (alpha = 255), never a checkerboard hole.
    const px = lastImage!.data
    const center = (100 * 320 + 160) * 4
    expect(px[center + 3]).toBe(255)
    expect(px[center + 7]).toBe(255)
  })
})
