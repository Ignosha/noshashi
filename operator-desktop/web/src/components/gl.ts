/* A WebGL program drawing one full-canvas quad, or null where WebGL can't run. */
export type Quad = { gl: WebGLRenderingContext; uniform: (name: string) => WebGLUniformLocation | null; draw: () => void; resize: (w: number, h: number) => void; dispose: () => void };

export function quad(canvas: HTMLCanvasElement, vertex: string, fragment: string): Quad | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true, powerPreference: "low-power" });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const g = gl;
  const compile = (type: number, src: string) => {
    const sh = g.createShader(type);
    if (!sh) return null;
    g.shaderSource(sh, src);
    g.compileShader(sh);
    return g.getShaderParameter(sh, g.COMPILE_STATUS) ? sh : null;
  };
  const vs = compile(g.VERTEX_SHADER, vertex);
  const fs = compile(g.FRAGMENT_SHADER, fragment);
  const prog = g.createProgram();
  if (!vs || !fs || !prog) return null;
  g.attachShader(prog, vs);
  g.attachShader(prog, fs);
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) return null;
  g.useProgram(prog);
  const buf = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const aPos = g.getAttribLocation(prog, "aPos");
  g.enableVertexAttribArray(aPos);
  g.vertexAttribPointer(aPos, 2, g.FLOAT, false, 0, 0);
  const uRes = g.getUniformLocation(prog, "uRes");
  const resize = (w: number, h: number) => {
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    g.viewport(0, 0, canvas.width, canvas.height);
    g.uniform2f(uRes, canvas.width, canvas.height);
  };
  return {
    gl: g,
    uniform: (name) => g.getUniformLocation(prog, name),
    draw: () => {
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    },
    resize,
    dispose: () => g.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
