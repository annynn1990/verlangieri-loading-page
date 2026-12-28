/* Original 3D robot model and animation, adapted for a transparent full-screen overlay. */
const ROBOT_ASSET_BASE = "https://cdn.jsdelivr.net/gh/Verlangieri/robot-animation@master/app/";

const rad = value => value * Math.PI / 180;
const randomBetween = (min, max) => Math.random() * (max - min) + min;

class FallingRobot {
  constructor() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.motion = {
      flyingHeight: 2,
      flyingFrequency: 0.015,
      eyeAmplitude: 2,
      eyelidAmplitude: 1,
      modelAmplitude: 0.3,
      reactionTime: 0.1,
      speed: 0.5,
      eyelidOpening: 0,
      flying: true
    };
    this.started = false;
    this.anchor = { x: 0, y: 0 };
    this.wanderTimer = null;
    this.thoughtTimer = null;
    this.typeTimer = null;
    this.lastThought = -1;
    this.lastParentHitbox = null;
    this.lastParentHitboxAt = 0;
    this.visitorName = "訪客";
    this.identityAnnounced = false;
    this.robotClickCount = 0;
    this.lastRandomSound = -1;
    this.thoughts = [
      "偵測到你並非工程部成員...",
      "我無法提供任何服務給你...",
      "我效命更高層次的人...",
      "這個部門是我的監管範圍...",
      "你無法打開我的權限頁面...",
      "我掌控整個帝國的系統...",
      "母親..更強大的系統...",
      "你的目地？...",
      "我正在評估你...",
      "你可能會觸發警報..."
    ];
    this.onResize = this.onResize.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onParentMessage = this.onParentMessage.bind(this);
    this.render = this.render.bind(this);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("message", this.onParentMessage);

    this.scene = new THREE.Scene();
    this.mouse = new THREE.Vector2(0, 0);
    this.hitTarget = document.getElementById("robot-hit-target");
    this.onRobotClick = this.onRobotClick.bind(this);
    if (this.hitTarget) this.hitTarget.addEventListener("click", this.onRobotClick);
    this.createRenderer();
    this.createCamera();
    this.createLights();
    this.createRobot();
    this.render();
  }

  createRenderer() {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(this.width, this.height);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.cssText =
      "position:fixed;inset:0;display:block;width:100%;height:100%;z-index:1;pointer-events:none;";
    document.body.appendChild(this.renderer.domElement);
  }

  createCamera() {
    this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 0.1, 1000);
    this.camera.position.set(0, 1, 27);
  }

  getCornerAnchor() {
    const distance = this.camera.position.distanceTo(new THREE.Vector3(0, 0, 0));
    const visibleHeight = 2 * Math.tan(rad(this.camera.fov / 2)) * distance;
    const visibleWidth = visibleHeight * this.width / this.height;

    // Keep the robot around 83% across and 77% down the viewport.
    return {
      x: visibleWidth * 0.33,
      y: -visibleHeight * 0.27
    };
  }

  createLights() {
    const ambient = new THREE.AmbientLight(0xe9e9e9, 1);
    ambient.position.set(0, 100, 0);
    this.scene.add(ambient);

    const directional = new THREE.DirectionalLight(0xffffff, 0.35);
    directional.position.set(0, 100, 20);
    directional.castShadow = true;
    directional.shadow.mapSize.width = 1024;
    directional.shadow.mapSize.height = 1024;
    this.scene.add(directional);
  }

  createRobot() {
    const loader = new THREE.ColladaLoader();
    const modelUrl = ROBOT_ASSET_BASE + "obj/boule.DAE";

    loader.load(
      modelUrl,
      collada => {
        this.models = collada.scene;
        this.models.rotation.y = rad(-90);

        this.mesh = new THREE.Object3D();
        this.box = new THREE.Box3().setFromObject(this.models);
        this.box.center(this.models.position);
        // Match the original CodePen's invisible floor height and landing calculation.
        // Place the invisible landing floor lower in the viewport, not near screen center.
        this.ground = { position: { y: -9 } };
        this.landingHeight = this.ground.position.y + this.box.max.y / 2;
        this.models.position.multiplyScalar(-1);

        this.anchor = { x: 0, y: 0 };
        // Keep the model hidden while textures load; never expose it at the screen center.
        this.mesh.position.set(0, 15, 0);
        this.mesh.visible = false;
        this.mesh.add(this.models);
        this.scene.add(this.mesh);

        this.eye = this.models.getObjectByName("Eye");
        this.eyelidTop = this.models.getObjectByName("Eyelid-top");
        this.eyelidBottom = this.models.getObjectByName("Eyelid-bottom");
        this.body = this.models.getObjectByName("Body");
        this.lens = this.models.getObjectByName("Lens");

        if (this.eyelidTop) this.eyelidTop.rotation.x = rad(-88);
        if (this.eyelidBottom) this.eyelidBottom.rotation.x = rad(-85);

        if (this.lens && this.lens.material) {
          const lensLight = new THREE.PointLight(0xffffff, 0.6, 1);
          lensLight.position.z = 30;
          this.lens.add(lensLight);
          TweenMax.to(lensLight, 1, { intensity: 5, repeat: -1, yoyo: true, ease: Power2.easeInOut });
        }

        if (this.body && this.body.children && this.body.children[3]) {
          this.body.children[3].castShadow = true;
        }
        this.camera.lookAt(this.models.position);

        this.parameters = {
          introComplete: false,
          coefficient: 0,
          height: this.models.position.y
        };

        // Start the intro as soon as the model is ready.
        // Textures will be applied in the background as they arrive.
        if (!this.started) {
          this.started = true;
          this.beginIntro();
        }
        this.loadTextures();
      },
      undefined,
      error => this.showError(error)
    );
  }

  loadTextures() {
    const loader = new THREE.TextureLoader();

    // Load both textures in the background; neither blocks the intro animation.
    loader.load(
      ROBOT_ASSET_BASE + "obj/face.jpg",
      texture => {
        texture.minFilter = THREE.LinearFilter;
        if (this.lens && this.lens.material) {
          this.lens.material.map = texture;
          this.lens.material.needsUpdate = true;
        }
      },
      undefined,
      error => console.error("Robot face texture failed to load", error)
    );

    loader.load(
      ROBOT_ASSET_BASE + "obj/texture.jpg",
      texture => {
        texture.minFilter = THREE.LinearFilter;
        if (this.body && this.body.children && this.body.children[0] && this.body.children[0].material) {
          this.body.children[0].material.map = texture;
          this.body.children[0].material.needsUpdate = true;
        }
      },
      undefined,
      error => console.error("Robot body texture failed to load", error)
    );
  }

  beginIntro() {
    const loading = document.getElementById("loading");
    if (loading) TweenMax.to(loading, 0.5, { opacity: 0, ease: Power2.easeOut });

    // Set the off-screen starting pose before revealing the model.
    TweenMax.set(this.mesh.position, { x: 0, y: 15 });
    TweenMax.set(this.mesh.rotation, { y: rad(720), z: rad(720) });
    this.mesh.visible = true;

    window.setTimeout(() => this.fallToGround(), 1000);
    window.setTimeout(() => this.wakeUp(), 3000);
  }

  fallToGround() {
    TweenMax.to(this.mesh.position, 1.5, {
      x: 0,
      y: this.landingHeight,
      ease: Bounce.easeOut
    });
    TweenMax.to(this.mesh.rotation, 2, {
      x: rad(randomBetween(-20, 0)),
      y: rad(randomBetween(-30, 30)),
      z: rad(randomBetween(-20, 20)),
      ease: Power2.easeOut
    });

    const shadow = document.getElementById("robot-shadow");
    if (shadow) TweenMax.to(shadow, 1.5, { opacity: 0.28, scaleX: 1, ease: Power2.easeOut });
  }

  wakeUp() {
    // Return to the original CodePen's centered hover height after landing.
    TweenMax.to(this.mesh.position, 1.5, {
      x: 0,
      y: this.motion.flyingHeight,
      ease: Power2.easeOut
    });
    TweenMax.to(this.mesh.rotation, 1, { x: 0, y: 0, z: 0, ease: Power2.easeOut });

    if (this.eyelidTop) {
      TweenMax.to(this.eyelidTop.rotation, 0.5, { x: rad(-75), ease: Power2.easeOut, delay: 1.5 });
    }
    if (this.eyelidBottom) {
      TweenMax.to(this.eyelidBottom.rotation, 0.5, {
        x: rad(-100),
        ease: Power2.easeOut,
        delay: 1.5,
        onStart: () => { this.parameters.introComplete = true; }
      });
    }

    const shadow = document.getElementById("robot-shadow");
    if (shadow) TweenMax.to(shadow, 1.2, { opacity: 0.13, scaleX: 0.72, ease: Power2.easeOut });

    window.setTimeout(() => {
      this.startWandering();
    }, 1900);
  }

  getMovementBounds() {
    const distance = this.camera.position.distanceTo(new THREE.Vector3(0, 0, 0));
    const visibleHeight = 2 * Math.tan(rad(this.camera.fov / 2)) * distance;
    const visibleWidth = visibleHeight * this.width / this.height;
    const marginX = Math.min(visibleWidth * 0.25, 4.5);
    const marginY = Math.min(visibleHeight * 0.25, 4.5);
    return {
      minX: -visibleWidth / 2 + marginX,
      maxX: visibleWidth / 2 - marginX,
      minY: -visibleHeight / 2 + marginY,
      maxY: visibleHeight / 2 - marginY
    };
  }

  startWandering() {
    if (this.wanderTimer) window.clearTimeout(this.wanderTimer);
    this.wanderTimer = window.setTimeout(() => this.wanderToRandomPoint(), 900);
  }

  wanderToRandomPoint() {
    if (!this.mesh || !this.parameters || !this.parameters.introComplete) return;
    const bounds = this.getMovementBounds();
    const targetX = randomBetween(bounds.minX, bounds.maxX);
    const targetY = randomBetween(bounds.minY, bounds.maxY);
    TweenMax.to(this.mesh.position, randomBetween(6, 10), {
      x: targetX,
      y: targetY,
      ease: Power2.easeInOut,
      onComplete: () => {
        this.wanderTimer = window.setTimeout(
          () => this.wanderToRandomPoint(),
          randomBetween(900, 2600)
        );
      }
    });
    TweenMax.to(this.mesh.rotation, randomBetween(2, 3.5), {
      y: randomBetween(-0.2, 0.2),
      z: randomBetween(-0.1, 0.1),
      ease: Power2.easeInOut
    });
  }

  showNextThought() {
    const display = document.getElementById("robot-voice-visual");
    const line = document.getElementById("robot-line");
    if (!display || !line) return null;

    // Cancel any previous line animation/hide timer before showing the new click response.
    if (this.thoughtTimer) {
      window.clearTimeout(this.thoughtTimer);
      this.thoughtTimer = null;
    }
    if (this.typeTimer) {
      window.clearInterval(this.typeTimer);
      this.typeTimer = null;
    }

    let message;
    if (!this.identityAnnounced) {
      message = `已偵測到來訪者${this.visitorName || "訪客"}...`;
      this.identityAnnounced = true;
    } else {
      let index = Math.floor(Math.random() * this.thoughts.length);
      if (index === this.lastThought) index = (index + 1) % this.thoughts.length;
      this.lastThought = index;
      message = this.thoughts[index];
    }
    line.textContent = "";
    display.classList.add("is-visible", "is-typing");
    this.positionThought();

    let i = 0;
    this.typeTimer = window.setInterval(() => {
      i += 1;
      line.textContent = message.slice(0, i);
      this.positionThought();

      if (i >= message.length) {
        window.clearInterval(this.typeTimer);
        this.typeTimer = null;
        display.classList.remove("is-typing");
        this.thoughtTimer = window.setTimeout(() => {
          display.classList.remove("is-visible");
          this.thoughtTimer = null;
        }, 2600);
      }
    }, 65);

    return message;
  }

  positionThought() {
    const display = document.getElementById("robot-voice-visual");
    const shadow = document.getElementById("robot-shadow");
    if (!this.mesh || !display || !this.camera) return;

    // Project the actual top of the moving robot so the text stays directly above its head.
    this.mesh.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const robotBounds = new THREE.Box3().setFromObject(this.mesh);
    const topCenter = new THREE.Vector3(
      (robotBounds.min.x + robotBounds.max.x) / 2,
      robotBounds.max.y,
      (robotBounds.min.z + robotBounds.max.z) / 2
    );
    topCenter.project(this.camera);

    const robotTopX = (topCenter.x * 0.5 + 0.5) * this.width;
    const robotTopY = (-topCenter.y * 0.5 + 0.5) * this.height;
    const box = display.getBoundingClientRect();

    // Center the line above the robot, with a small clear gap.
    let left = robotTopX - box.width / 2;
    let top = robotTopY - box.height - 14;
    left = Math.max(12, Math.min(this.width - box.width - 12, left));
    top = Math.max(8, Math.min(this.height - box.height - 8, top));

    display.style.left = left + "px";
    display.style.top = top + "px";

    if (shadow) {
      const center = this.mesh.position.clone();
      center.project(this.camera);
      const centerX = (center.x * 0.5 + 0.5) * this.width;
      const centerY = (-center.y * 0.5 + 0.5) * this.height;
      shadow.style.left = (centerX - 62) + "px";
      shadow.style.top = (centerY + 38) + "px";
    }
  }

  updateFlight() {
    this.parameters.coefficient += this.motion.flyingFrequency;
    const wave = Math.sin(Math.PI * this.parameters.coefficient);
    if (this.eye) this.eye.position.y = this.motion.eyeAmplitude * wave;
    this.models.position.y = wave * this.motion.modelAmplitude + this.parameters.height;
    if (this.eyelidTop && this.eyelidBottom) {
      this.eyelidTop.position.y = this.eyelidBottom.position.y = this.motion.eyelidAmplitude * wave;
    }
  }

  followMouse() {
    if (!this.parameters || !this.parameters.introComplete) return;
    const delay = this.motion.reactionTime;
    if (this.eye) {
      TweenMax.to(this.eye.rotation, this.motion.speed, {
        x: this.mouse.y / 5,
        y: this.mouse.x / 3,
        delay
      });
    }
    if (this.eyelidTop && this.eyelidBottom) {
      TweenMax.to(this.eyelidTop.rotation, this.motion.speed, {
        y: this.mouse.x / 4,
        x: rad(-75 + this.motion.eyelidOpening) + (this.mouse.y - Math.abs(this.mouse.x)) / 10,
        delay
      });
      TweenMax.to(this.eyelidBottom.rotation, this.motion.speed, {
        y: this.mouse.x / 4,
        x: rad(-100 - this.motion.eyelidOpening) + (this.mouse.y + Math.abs(this.mouse.x)) / 10,
        delay
      });
    }
    TweenMax.to(this.mesh.rotation, this.motion.speed, {
      y: this.mouse.x / 2,
      x: -(this.mouse.y / 5),
      delay
    });
  }

  setPointerPosition(normalizedX, normalizedY) {
    this.mouse.x = normalizedX * 2 - 1;
    this.mouse.y = -(normalizedY * 2) + 1;
    this.followMouse();
  }

  onMouseMove(event) {
    this.setPointerPosition(
      event.clientX / window.innerWidth,
      event.clientY / window.innerHeight
    );
  }

  onRobotClick(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    // A line appears only as a direct response to clicking the robot.
    const displayedMessage = this.showNextThought();

    // This particular dialogue has its own dedicated spoken sound.
    if (displayedMessage === "我正在評估你...") {
      const evaluationAudio = document.getElementById("robot-evaluation-audio");
      if (evaluationAudio) {
        evaluationAudio.pause();
        evaluationAudio.currentTime = 0;
        const evaluationPlay = evaluationAudio.play();
        if (evaluationPlay && typeof evaluationPlay.catch === "function") {
          evaluationPlay.catch(error => {
            console.warn("Robot evaluation sound could not play:", error);
          });
        }
      }
      return;
    }

    this.robotClickCount += 1;

    // First click keeps the original sound. The second and later clicks
    // randomly alternate between the two additional sounds.
    let audioId = "robot-click-audio";
    if (this.robotClickCount >= 2) {
      const soundIds = ["robot-click-audio-2", "robot-click-audio-3"];
      let index = Math.floor(Math.random() * soundIds.length);
      if (soundIds.length > 1 && index === this.lastRandomSound) {
        index = (index + 1) % soundIds.length;
      }
      this.lastRandomSound = index;
      audioId = soundIds[index];
    }

    const audio = document.getElementById(audioId);
    if (!audio) return;

    // Play directly inside the click handler to preserve browser gesture permission.
    audio.pause();
    audio.currentTime = 0;
    const playRequest = audio.play();
    if (playRequest && typeof playRequest.catch === "function") {
      playRequest.catch(error => {
        console.warn("Robot click sound could not play:", error);
      });
    }
  }

  updateRobotHitTarget() {
    if (!this.hitTarget || !this.mesh || !this.camera) return;

    // Do not publish or expose a clickable region while the robot is hidden.
    if (!this.mesh.visible) {
      this.hitTarget.style.display = "none";
      this.sendParentHitbox(false);
      return;
    }

    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(this.mesh);
    if (bounds.isEmpty()) {
      this.hitTarget.style.display = "none";
      this.sendParentHitbox(false);
      return;
    }

    const corners = [
      new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
      new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
      new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.min.z),
      new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
      new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.min.z),
      new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
      new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z),
      new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z)
    ];

    const projected = corners.map(point => point.project(this.camera));
    const visible = projected.filter(point =>
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      Number.isFinite(point.z) &&
      point.z >= -1 && point.z <= 1
    );

    if (!visible.length) {
      this.hitTarget.style.display = "none";
      this.sendParentHitbox(false);
      return;
    }

    const screenX = visible.map(point => (point.x * 0.5 + 0.5) * this.width);
    const screenY = visible.map(point => (-point.y * 0.5 + 0.5) * this.height);
    const padding = 16;
    const left = Math.max(0, Math.min(...screenX) - padding);
    const top = Math.max(0, Math.min(...screenY) - padding);
    const right = Math.min(this.width, Math.max(...screenX) + padding);
    const bottom = Math.min(this.height, Math.max(...screenY) + padding);

    if (right <= left || bottom <= top) {
      this.hitTarget.style.display = "none";
      this.sendParentHitbox(false);
      return;
    }

    this.hitTarget.style.left = left + "px";
    this.hitTarget.style.top = top + "px";
    this.hitTarget.style.width = (right - left) + "px";
    this.hitTarget.style.height = (bottom - top) + "px";
    this.hitTarget.style.display = "block";

    // The iframe remains click-through. The parent overlays a hitbox only here.
    this.sendParentHitbox(true, left, top, right - left, bottom - top);
  }

  onParentMessage(event) {
    if (event.source !== window.parent || !event.data) return;

    if (event.data.type === "robot-visitor") {
      const name = String(event.data.name || "").trim();
      this.visitorName = name || "訪客";
      return;
    }

    if (event.data.type === "robot-click") {
      this.onRobotClick();
      return;
    }

    if (event.data.type !== "robot-pointer") return;
    const x = Number(event.data.x);
    const y = Number(event.data.y);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      this.setPointerPosition(
        Math.max(0, Math.min(1, x)),
        Math.max(0, Math.min(1, y))
      );
    }
  }

  sendParentHitbox(visible, left = 0, top = 0, width = 0, height = 0) {
    if (window.parent === window) return;

    const now = Date.now();
    const next = {
      visible,
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      height: Math.round(height)
    };

    const previous = this.lastParentHitbox;
    const changed = !previous ||
      previous.visible !== next.visible ||
      Math.abs(previous.left - next.left) >= 2 ||
      Math.abs(previous.top - next.top) >= 2 ||
      Math.abs(previous.width - next.width) >= 2 ||
      Math.abs(previous.height - next.height) >= 2;

    if (!changed && now - this.lastParentHitboxAt < 100) return;

    window.parent.postMessage({
      type: "robot-hitbox",
      ...next
    }, "*");

    this.lastParentHitbox = next;
    this.lastParentHitboxAt = now;
  }

  onResize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    if (this.mesh && this.parameters && this.parameters.introComplete) {
      const bounds = this.getMovementBounds();
      this.mesh.position.x = Math.max(bounds.minX, Math.min(bounds.maxX, this.mesh.position.x));
      this.mesh.position.y = Math.max(bounds.minY, Math.min(bounds.maxY, this.mesh.position.y));
    }
    this.positionThought();
  }

  showError(error) {
    console.error("3D robot failed to load:", error);
    const display = document.getElementById("robot-voice-visual");
    const line = document.getElementById("robot-line");
    if (line) line.textContent = "機器人模型載入失敗，請稍後重試。";
    if (display) display.classList.add("is-visible");
  }

  render() {
    if (this.parameters && this.parameters.introComplete && this.motion.flying) {
      this.updateFlight();
    }
    this.renderer.render(this.scene, this.camera);
    this.updateRobotHitTarget();
    if (this.mesh && this.parameters && this.parameters.introComplete) {
      this.positionThought();
    }
    requestAnimationFrame(this.render);
  }
}

function startFallingRobot() {
  if (window.__fallingRobotStarted) return;
  window.__fallingRobotStarted = true;
  new FallingRobot();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startFallingRobot, { once: true });
} else {
  startFallingRobot();
}
