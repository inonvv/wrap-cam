// Draws the frame with the paint effect. WebGL.

import { VERTEX, FRAGMENT } from './shaders.js';

const MAX_SIDE = 1280; // biggest side of the drawn picture

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

function makeTexture(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

export function createRenderer(canvas) {
  // preserveDrawingBuffer: the picture can be read back (save, tests).
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, alpha: false });
  if (!gl) throw new Error('no webgl');

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);

  // One big triangle pair that covers the picture.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const frameTex = makeTexture(gl);
  const maskTex = makeTexture(gl);
  const decalTex = makeTexture(gl);
  const liveryTex = makeTexture(gl);
  gl.uniform1i(gl.getUniformLocation(program, 'uLivery'), 3);
  const uPattern = gl.getUniformLocation(program, 'uPattern');
  const uStudied = gl.getUniformLocation(program, 'uStudied');
  gl.uniform1i(gl.getUniformLocation(program, 'uDecals'), 2);
  const uCar = gl.getUniformLocation(program, 'uCar');
  const uStickers = gl.getUniformLocation(program, 'uStickers');
  gl.uniform1i(gl.getUniformLocation(program, 'uFrame'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'uMask'), 1);
  const uColor = gl.getUniformLocation(program, 'uColor');
  const uBody = gl.getUniformLocation(program, 'uBody');
  const uOn = gl.getUniformLocation(program, 'uOn');
  const uTexel = gl.getUniformLocation(program, 'uTexel');
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  let hasMask = false;
  let hasDecals = false;
  let hasLivery = false;

  return {
    // mask: Uint8Array of 0 to 255, or null to remove it.
    setMask(mask, width, height) {
      hasMask = mask !== null;
      if (!hasMask) return;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, width, height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, mask);
      gl.uniform2f(uTexel, 1 / width, 1 / height);
    },

    // on: true when the mask holds only the paint parts of a studied photo.
    setStudied(on) {
      gl.uniform1f(uStudied, on ? 1 : 0);
    },

    // layer: a canvas with the stickers, the size of the picture. null hides them.
    setDecals(layer) {
      hasDecals = layer !== null;
      if (!hasDecals) return;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, decalTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
    },

    // layer: a canvas with the livery pattern. null hides it.
    setLivery(layer) {
      hasLivery = layer !== null;
      if (!hasLivery) return;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, liveryTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
    },

    // source: video or canvas. color and body: [r, g, b] from 0 to 1. color can be null.
    draw(source, sourceWidth, sourceHeight, color, body) {
      const scale = Math.min(1, MAX_SIDE / Math.max(sourceWidth, sourceHeight));
      const width = Math.round(sourceWidth * scale);
      const height = Math.round(sourceHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, frameTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);

      const on = hasMask && color !== null;
      gl.uniform1f(uOn, on ? 1 : 0);
      gl.uniform1f(uCar, hasMask ? 1 : 0);
      gl.uniform1f(uStickers, hasDecals ? 1 : 0);
      gl.uniform1f(uPattern, hasMask && hasLivery ? 1 : 0);
      gl.uniform3fv(uBody, body);
      if (on) gl.uniform3fv(uColor, color);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}
