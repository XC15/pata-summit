import { PANO_FRAGMENT, PANO_VERTEX } from "./pano-math";

function shader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const item = gl.createShader(type);
  if (!item) throw new Error("shader");
  gl.shaderSource(item, source);
  gl.compileShader(item);
  if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(item) ?? "shader");
  }
  return item;
}

export function paintPanorama(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d");
  const sky = ctx.createLinearGradient(0, 0, 0, 560);
  sky.addColorStop(0, "#141b33");
  sky.addColorStop(0.55, "#3d4f78");
  sky.addColorStop(1, "#e39a62");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 2048, 560);
  const ground = ctx.createLinearGradient(0, 560, 0, 1024);
  ground.addColorStop(0, "#6e5a45");
  ground.addColorStop(1, "#1b1714");
  ctx.fillStyle = ground;
  ctx.fillRect(0, 560, 2048, 464);
  ctx.fillStyle = "#d7a441";
  ctx.fillRect(0, 552, 2048, 4);
  for (let i = 0; i < 28; i += 1) {
    const x = (i * 73) % 2048;
    const h = 40 + ((i * 37) % 90);
    ctx.fillStyle = i % 3 === 0 ? "#2a2420" : "#3a312b";
    ctx.fillRect(x, 552 - h, 36 + (i % 4) * 8, h);
  }
  ctx.strokeStyle = "#7eb6c9";
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(0, 640);
  for (let x = 0; x <= 2048; x += 40) ctx.lineTo(x, 640 + Math.sin(x / 180) * 26);
  ctx.stroke();
  ctx.fillStyle = "#f4efe4";
  ctx.beginPath();
  ctx.arc(420, 180, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(244,239,228,0.55)";
  ctx.font = "700 42px sans-serif";
  ctx.textAlign = "center";
  const marks: [number, string][] = [
    [2048 * ((20 / 360 + 0.5) % 1), "桁架"],
    [2048 * ((140 / 360 + 0.5) % 1), "河岸"],
    [2048 * ((230 / 360 + 0.5) % 1), "1889"],
    [2048 * ((300 / 360 + 0.5) % 1), "仰角"],
  ];
  for (const [x, label] of marks) {
    ctx.fillStyle = "rgba(215,164,65,0.9)";
    ctx.fillRect(x - 46, 300, 92, 64);
    ctx.fillStyle = "#1c1915";
    ctx.fillText(label, x, 344);
  }
  ctx.fillStyle = "rgba(244,239,228,0.82)";
  ctx.font = "600 36px sans-serif";
  ctx.fillText("占位素材 · 不可商用", 1024, 80);
  return canvas;
}

export class PanoView {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  yaw = 0;
  pitch = 0;
  fov = (70 * Math.PI) / 180;
  private frame = 0;

  mount(canvas: HTMLCanvasElement): void {
    const gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("webgl");
    const program = gl.createProgram();
    if (!program) throw new Error("program");
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, PANO_VERTEX));
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, PANO_FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintPanorama());
    this.gl = gl;
    this.program = program;
    for (const name of ["uTex", "uRes", "uYaw", "uPitch", "uFov"]) this.loc[name] = gl.getUniformLocation(program, name);
    this.resize();
  }

  resize(): void {
    const gl = this.gl;
    const canvas = gl?.canvas as HTMLCanvasElement | undefined;
    if (!gl || !canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(2, Math.floor(canvas.clientWidth * ratio));
    const height = Math.max(2, Math.floor(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  draw(): void {
    const gl = this.gl;
    if (!gl || !this.program) return;
    gl.useProgram(this.program);
    gl.uniform1i(this.loc.uTex, 0);
    gl.uniform2f(this.loc.uRes, gl.canvas.width, gl.canvas.height);
    gl.uniform1f(this.loc.uYaw, this.yaw);
    gl.uniform1f(this.loc.uPitch, this.pitch);
    gl.uniform1f(this.loc.uFov, this.fov);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  start(onFrame?: () => void): void {
    const loop = () => {
      this.draw();
      onFrame?.();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.gl = null;
  }
}
