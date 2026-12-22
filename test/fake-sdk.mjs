// Stands in for @smartspectra/node-sdk in server.test.js, so the server's live path runs with
// no camera and no key. FAKE_SDK is JSON: { script: [[ms, event, ...args]], stopMs, fails }.
// It opens nothing and measures nothing.
const plan = JSON.parse(process.env.FAKE_SDK ?? '{}');
export const MetricType = new Proxy({}, { get: (_, name) => String(name) });
export const SmartSpectraLogLevel = { kWarning: 2 };
export const CameraSelection = { default: {}, byId: (id) => ({ id }) };
export const decodeMetrics = (m) => m;
export class SmartSpectraSDK {
  static version = 'fake';
  static open = 0; // cameras on
  static availableCameras() { return [{ id: 'fake', name: 'Fake camera' }]; }
  handlers = {}; timers = [];
  on(name, fn) { this.handlers[name] = fn; return this; }
  useCamera() { return this; }
  start() {
    if (plan.fails) throw Object.assign(new Error(plan.fails.message), plan.fails);
    console.log(`fake cameras on: ${++SmartSpectraSDK.open}`);
    for (const [ms, name, ...args] of plan.script ?? []) this.timers.push(setTimeout(() => this.handlers[name]?.(...args), ms));
  }
  async stopAsync() {
    for (const [name, ...args] of plan.whileStopping ?? []) this.handlers[name]?.(...args);
    await new Promise((r) => setTimeout(r, plan.stopMs ?? 0));
    this.timers.forEach(clearTimeout);
    console.log(`fake cameras on: ${--SmartSpectraSDK.open}`);
  }
  async destroy() {}
}
