let cached: boolean | undefined;

/** One-time probe for a WebGL2 context (three r176 requires WebGL2). Never throws. */
export function hasWebGL(): boolean {
  if (cached !== undefined) return cached;
  try {
    if (
      typeof window === "undefined" ||
      typeof WebGL2RenderingContext === "undefined"
    ) {
      cached = false;
    } else {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      cached = gl !== null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    cached = false;
  }
  return cached;
}
