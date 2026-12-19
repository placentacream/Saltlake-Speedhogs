// The menu and the race share one context, opened on the first user gesture.
// Keeping this module independent of WebGL lets the menu start up on its own.
let context;
export function soundContext() {
  if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
  if (context.state === 'suspended') context.resume().catch(() => {});
  return context;
}
