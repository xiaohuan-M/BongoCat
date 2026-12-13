/* Optional renderer for the workshop and transparent Electron pet.
 * The owner of Motion and the frame loop is always studio.js.
 */
(function (root) {
  'use strict';
  const cameras = {
    desk:    { yaw: .12, pitch: .33, zoom: 1 },
    face:    { yaw: 0, pitch: .16, zoom: 1.48, y: 3.22 },
    angle:   { yaw: .65, pitch: .29, zoom: 1 },
    profile: { yaw: 1.12, pitch: .22, zoom: 1 },
  };

  class StarStudioView {
    constructor(motion, onLost) {
      const surface = document.createElement('canvas');
      this.surface = surface;
      this.renderer = new PAW.Renderer(surface, PAW.atlas());
      this.pet = new PAW.Pet();
      this.pet.m = motion;
      this.onLost = onLost;
      this.inspection = 'desk';
      this.width = this.height = 1;
      this.nextGift = -Infinity;
      this.automatic = true;
      this.reset(motion.t);
      surface.addEventListener('webglcontextlost', onLost);
    }
    reset(t) {
      this.previousFast = this.burst = -Infinity;
      this.busyUntil = t;
      this.pet.resetPose(t);
    }
    dispose() {
      this.surface.removeEventListener('webglcontextlost', this.onLost);
      this.surface.remove();
      // This canvas belongs only to this optional renderer. Release its GPU allocations.
      this.renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    inspect(pose) {
      if (Object.hasOwn(cameras, pose)) this.inspection = pose;
    }
    resize(w, h, ratio = devicePixelRatio || 1) {
      this.width = w;
      this.height = h;
      const scale = Math.min(Math.max(ratio, 1.6), 2.5, Math.sqrt(2200000 / (w * h)));
      const width = Math.round(w * scale), height = Math.round(h * scale);
      if (this.surface.width !== width) this.surface.width = width;
      if (this.surface.height !== height) this.surface.height = height;
    }
    hit(x, y) {
      const p = this.pet, cam = p.cam;
      const head = p.headAt.clone().project(cam);
      const dx = (x - head.x) * (cam.right - cam.left) * .5;
      const dy = (y - head.y) * (cam.top - cam.bottom) * .5;
      if ((dx/1.72)**2 + (dy/1.49)**2 < 1 || (Math.abs(dx)<1.54 && dy>.98 && dy<2.08))
        return 'head';
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x, y), cam);
      const top = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.338);
      const at = ray.ray.intersectPlane(top, new THREE.Vector3());
      if (!at) return null;
      const mouse = p.desk.mouse.position;
      if ((at.x-mouse.x)**2/.21 + (at.z-mouse.z)**2/.51 <= 1) return 'mouse';
      for (const [code, {key}] of p.desk.keys)
        if (Math.abs(at.x-key.x) < key.width/2+.014 && Math.abs(at.z-key.z)<.133) return code;
      return null;
    }
    cancel(t) {
      this.pet.cancelStar(t);
      this.burst = this.previousFast = -Infinity;
      this.busyUntil = Math.min(this.busyUntil, t + .35);
    }
    act(action, t, side = .45, automatic = false) {
      if (this.pet.m.privacy) return;
      this.burst = this.previousFast = -Infinity;
      if (action === 'chase') {
        this.pet.star(t, automatic);
        this.busyUntil = t + 5.4;
        this.nextGift = t + 20;
      } else {
        this.pet.cancelStar(t);
        if (action === 'visit') { this.pet.visit(t); this.busyUntil = t + 3.3; return; }
        if (action === 'sneeze') this.pet.sneeze(t);
        if (action === 'pat') this.pet.touch(t, side);
        this.busyUntil = t + 2.4;
      }
    }
    key(code, t) {
      if (code === 'Enter') this.act('chase', t);
      else {
        this.cancel(t);
        if (code.startsWith('Key') && this.pet.m.kps >= 6.4) this.burst = t;
      }
    }
    // The existing desktop hook sends only a coarse speed level every 400 ms.
    activity(t, level) {
      const previous = this.previousFast;
      this.cancel(t);
      if (level !== 3 || this.pet.m.privacy) return;
      if (t > previous && t - previous < .66) this.burst = t;
      this.previousFast = t;
    }
    setAutonomy(on) {
      if (!on) this.burst = this.previousFast = -Infinity;
      this.automatic = this.pet.autonomous = this.pet.buddy = on;
    }
    render(motion, t) {
      if (t - this.burst >= .93) {
        const recent = t - this.burst < 1.4;
        this.burst = -Infinity;
        if (this.automatic && recent && t >= this.nextGift && !motion.privacy &&
            !motion.held.size && !motion.buttons && !motion.petTrail &&
            t - motion.lastInput > .53) this.act('chase', t, undefined, true);
      }
      // advance() has already stepped the shared motion driver exactly once.
      this.pet.simulate(t, true);
      this.draw(t);
    }
    draw(t) {
      const camera = cameras[this.inspection];
      const zoom = this.inspection === 'face'
        ? Math.min(camera.zoom, 1.12 * Math.max(1, this.width / this.height)) : camera.zoom;
      this.renderer.draw(this.pet.draw(t, this.width, this.height, { ...camera, zoom, cutout: true }));
    }
    snapshot() {
      this.draw(this.pet.m.t);
      return this.surface.toDataURL('image/png');
    }
  }
  root.StarStudioView = StarStudioView;
})(globalThis);
