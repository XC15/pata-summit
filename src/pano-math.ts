const toRad = (deg: number) => (deg * Math.PI) / 180;

export function hotspotScreen(
  camYawDeg: number,
  camPitchDeg: number,
  fovDeg: number,
  width: number,
  height: number,
  hotYawDeg: number,
  hotPitchDeg: number,
): { x: number; y: number } | null {
  const yaw = toRad(camYawDeg);
  const pitch = toRad(camPitchDeg);
  const hotPitch = toRad(hotPitchDeg);
  const cosPitch = Math.cos(hotPitch);
  const x = Math.sin(toRad(hotYawDeg)) * cosPitch;
  const y = Math.sin(hotPitch);
  const z = Math.cos(toRad(hotYawDeg)) * cosPitch;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const x1 = x * cosYaw - z * sinYaw;
  const z1 = x * sinYaw + z * cosYaw;
  const cosCam = Math.cos(pitch);
  const sinCam = Math.sin(pitch);
  const y2 = y * cosCam - z1 * sinCam;
  const z2 = y * sinCam + z1 * cosCam;
  if (z2 <= 0.05) return null;
  const tanHalf = Math.tan(toRad(fovDeg) / 2);
  const aspect = width / height;
  const ndcX = x1 / (z2 * tanHalf * aspect);
  const ndcY = y2 / (z2 * tanHalf);
  if (Math.abs(ndcX) > 1.05 || Math.abs(ndcY) > 1.05) return null;
  return { x: (ndcX * 0.5 + 0.5) * width, y: (0.5 - ndcY * 0.5) * height };
}

export const PANO_VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const PANO_FRAGMENT = `
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uYaw;
uniform float uPitch;
uniform float uFov;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 ndc = vec2(uv.x * 2.0 - 1.0, uv.y * 2.0 - 1.0);
  float aspect = uRes.x / uRes.y;
  float th = tan(uFov * 0.5);
  vec3 dir = normalize(vec3(ndc.x * th * aspect, ndc.y * th, 1.0));
  float cp = cos(uPitch);
  float sp = sin(uPitch);
  vec3 d1 = vec3(dir.x, dir.y * cp + dir.z * sp, -dir.y * sp + dir.z * cp);
  float cy = cos(uYaw);
  float sy = sin(uYaw);
  vec3 d2 = vec3(d1.x * cy + d1.z * sy, d1.y, -d1.x * sy + d1.z * cy);
  float lon = atan(d2.x, d2.z);
  float lat = asin(clamp(d2.y, -1.0, 1.0));
  vec2 tuv = vec2(lon / 6.2831853 + 0.5, 0.5 - lat / 3.1415926);
  gl_FragColor = texture2D(uTex, tuv);
}
`;
