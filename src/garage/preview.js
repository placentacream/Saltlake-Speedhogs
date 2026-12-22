import { I, model, mul, ortho, view } from '../math.js';
import { visitBike, vertices } from './model.js';

// The preview is drawn only on edits, resize or drag. It owns its GL state
// so the title camera and a running game never inherit workshop settings.
export function showroom(canvas, stage = false) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
  if (!gl) throw Error('WebGL unavailable');
  const program = gl.createProgram();
  for (const [stage, src] of [
    [
      gl.VERTEX_SHADER,
      `
    attribute vec3 position, normal;
    uniform mat4 transform, vp;
    varying vec3 n;
    void main(){
      mat3 m=mat3(transform);
      n=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
      gl_Position=vp*transform*vec4(position,1.);
    }`,
    ],
    [
      gl.FRAGMENT_SHADER,
      `
    precision mediump float;
    varying vec3 n;
    uniform vec3 tint,eye;
    void main(){
      vec3 a=normalize(n),key=normalize(vec3(.65,1.,-.45));
      float light=.57+.48*max(dot(key,a),0.)+.16*a.y;
      float spec=pow(max(dot(normalize(key+eye),a),0.),24.);
      float rim=pow(1.-abs(dot(a,eye)),3.);
      gl_FragColor=vec4(tint*light+vec3(.36,.32,.28)*spec+vec3(.19,.29,.4)*rim,1.);
    }`,
    ],
  ]) {
    const shader = gl.createShader(stage);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffers = new Map(),
    location = (key) => gl.getUniformLocation(program, key);
  const vp = location('vp'),
    transform = location('transform'),
    tint = location('tint'),
    eye = location('eye');
  const pos = gl.getAttribLocation(program, 'position'),
    norm = gl.getAttribLocation(program, 'normal');
  gl.enableVertexAttribArray(pos);
  gl.enableVertexAttribArray(norm);
  gl.enable(gl.DEPTH_TEST);
  let build,
    angle = -0.32,
    spinning = false,
    drag;
  function render() {
    if (!build || !canvas.clientWidth || !canvas.clientHeight) return;
    const dpr = Math.min(2, devicePixelRatio);
    const width = Math.round(canvas.clientWidth * dpr),
      height = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const size = build.wheelbase + (build.front.r + build.rear.r) * build.scale;
    const x = Math.max(size * 0.596, (1.04 * width) / height),
      y = (x * height) / width;
    const dir = [Math.cos(angle), 0.215, Math.sin(angle)];
    gl.uniform3fv(
      eye,
      dir.map((v) => v / Math.hypot(...dir))
    );
    const camera = view(
      dir.map((v) => v * 8),
      [0, 0, 0]
    );
    const center = model(0, -0.709, (build.frontArm - build.rearArm) / 2);
    gl.uniformMatrix4fv(vp, false, mul(ortho(-x, x, -y, y, 0.1, 20), mul(camera, center)));
    const emit = ({ shape, color }, m) => {
      if (!buffers.has(shape)) {
        const buffer = gl.createBuffer(),
          data = vertices(shape);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        buffers.set(shape, { buffer, count: data.length / 6 });
      }
      const { buffer, count } = buffers.get(shape);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(norm, 3, gl.FLOAT, false, 24, 12);
      const rgb = parseInt(color, 16);
      gl.uniform3f(tint, (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
      gl.uniformMatrix4fv(transform, false, m);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    };
    if (stage) {
      const mid = (build.rearArm - build.frontArm) / 2,
        r = size * 0.585;
      emit({ shape: 'cyl', color: '2c2743' }, model(0, -0.035, mid, r, 0.03, r));
      emit({ shape: 'cyl', color: 'ff8f1f' }, model(0, -0.075, mid, r * 1.025, 0.018, r * 1.025));
      emit({ shape: 'cyl', color: '171427' }, model(0, -0.13, mid, r * 0.96, 0.04, r * 0.96));
    }
    visitBike({ build }, I, emit);
  }
  canvas.onpointerdown = (e) => {
    drag = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (drag == null) return;
    angle += (e.clientX - drag) * 0.014;
    drag = e.clientX;
    render();
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  // The turntable only turns while someone can see it.
  function turnSlowly(last) {
    requestAnimationFrame((now) => {
      if (!canvas.getClientRects().length) {
        spinning = false;
        return;
      }
      if (drag == null && !document.querySelector('dialog[open]')) {
        angle += Math.min(0.05, (now - last) / 1000) * 0.55;
        render();
      }
      turnSlowly(now);
    });
  }
  new ResizeObserver(render).observe(canvas);
  return {
    show(t) {
      build = t;
      render();
    },
    spin() {
      if (spinning) return;
      spinning = true;
      turnSlowly(performance.now());
    },
    turn(delta) {
      angle += delta;
      render();
    },
  };
}
