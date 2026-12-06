// Compile every material's shader program up front (KHR_parallel_shader_compile when the GPU has it), so the first
// frame that shows a monster, tower or effect doesn't stall while its shader compiles (owner: skip building shaders
// during play). Called once the world is built and again whenever art is swapped in.
type Compiler<S, C> = { compileAsync?: (scene: S, camera: C) => Promise<unknown> }

export function warmShaders<S, C>(renderer: Compiler<S, C>, scene: S, camera: C): Promise<void> {
  if (!renderer.compileAsync) return Promise.resolve()
  return renderer.compileAsync(scene, camera).then(() => undefined, (e) => console.warn("shader warm-up failed", e))
}
