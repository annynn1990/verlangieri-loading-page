/* Original Verlangieri robot model with centered entrance, autonomous roaming and holographic thoughts. */
const ROBOT_ASSET_BASE = "https://cdn.jsdelivr.net/gh/Verlangieri/robot-animation@master/app/";
const rad = value => value * Math.PI / 180;
const randomBetween = (min, max) => Math.random() * (max - min) + min;

class FallingRobot {
  constructor() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.motion = {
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
    this.mesh = null;
    this.models = null;
    this.parameters = null;
    this.wanderTimer = null;
    this.thoughtTimer = null;
    this.typeTimer = null;
    this.lastThought = -1;
    this.thoughts = [
      "嗯？這裡好像有新東西。",
      "讓我四處看看……",
      "今天的網頁真熱鬧。",
      "巡邏中，請不要打擾一台認真的機器人。",
      "咦，我是不是又飄遠了？",
      "保持平衡……左邊一點，再右邊一點。",
      "目前一切正常，繼續探索。",
      "我剛剛看到什麼了？再飛近一點。",
      "休息一下，再出發！",
      "嗶——探索模式運作良好。"
    ];

    this.mouse = new THREE.Vector2(0, 0);
    this.onResize = this.onResize.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onParentMessage = this.onParentMessage.bind(this);
    this.render = this.render.bind(this);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("message", this.onParentMessage);

    this.scene = new THREE.Scene();
    this.createRenderer();
    this.createCamera();
    this.createLights();
    this.createRobot();
    this.render();
  }

  createRenderer() {
    try {
      this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(this.width, this.height);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.domElement.style.cssText =
        "position:fixed;inset:0;display:block;width:100%;height:100%;z-index:1;pointer-events:none;";
      document.body.appendChild(this.renderer.domElement);
    } catch (error) {
      this.showError("瀏覽器無法啟動 3D 圖像功能。");
      throw error;
    }
  }

  createCamera() {
    this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 0.1, 1000);
    this.camera.position.set(0, 1, 27);
    this.camera.lookAt(new THREE.Vector3(0, 0, 0));
  }

  getVisibleWorldSize() {
    const distance = this.camera.position.length();
    const visibleHeight = 2 * Math.tan(rad(this.camera.fov / 2)) * distance;
    return {
      width: visibleHeight * this.width / this.height,
      height: visibleHeight
    };
  }

  getMovementBounds() {
    const visible = this.getVisibleWorldSize();
    const size = this.modelSize || new THREE.Vector3(4, 5, 2);
    const marginX = Math.min(visible.width * 0.28, Math.max(2.4, size.x * 0.58));
    const marginY = Math.min(visible.height * 0.28, Math.max(2.4, size.y * 0.58));
    return {
      minX: -visible.width / 2 + marginX,
      maxX: visible.width / 2 - marginX,
      minY: -visible.height / 2 + marginY,
      maxY: visible.height / 2 - marginY
    };
  }

  createLights() {
    this.scene.add(new THREE.AmbientLight(0xe9e9e9, 1));
    const directional = new THREE.DirectionalLight(0xffffff, 0.45);
    directional.position.set(0, 100, 20);
    directional.castShadow = true;
    directional.shadow.mapSize.width = 1024;
    directional.shadow.mapSize.height = 1024;
    this.scene.add(directional);
  }

  createRobot() {
    if (!window.THREE || !THREE.ColladaLoader) {
      this.showError("3D 元件未能載入。");
      return;
    }

    const loader = new THREE.ColladaLoader();
    loader.load(
      ROBOT_ASSET_BASE + "obj/boule.DAE",
      collada => {
        try {
          this.models = collada.scene;
          this.models.rotation.y = rad(-90);

          this.mesh = new THREE.Object3D();
          const bounds = new THREE.Box3().setFromObject(this.models);
          // Three.js r79 uses center(target); getCenter/getSize are newer API names.
          const center = new THREE.Vector3();
          bounds.center(center);
          this.modelSize = bounds.max.clone().sub(bounds.min);

          // Move the model geometry's center to the mesh pivot.
          this.models.position.copy(center).multiplyScalar(-1);
          this.mesh.add(this.models);
          this.scene.add(this.mesh);

          // The camera now points at the same scene origin as the centered model.
          this.camera.position.set(0, 1, 27);
          this.camera.lookAt(new THREE.Vector3(0, 0, 0));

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
            TweenMax.to(lensLight, 1, {
              intensity: 5, repeat: -1, yoyo: true, ease: Power2.easeInOut
            });
          }

          if (this.body && this.body.children && this.body.children[3]) {
            this.body.children[3].castShadow = true;
          }

          this.parameters = {
            introComplete: false,
            coefficient: 0,
            height: this.models.position.y
          };

          this.loadTextures();
        } catch (error) {
          console.error("Robot setup failed:", error);
          this.showError("機器人模型初始化失敗。");
        }
      },
      undefined,
      error => {
        console.error("Robot model failed to load:", error);
        this.showError("機器人模型載入失敗。");
      }
    );
  }

  loadTextures() {
    const loader = new THREE.TextureLoader();
    let settled = 0;
    const settle = () => {
      settled += 1;
      if (settled >= 2 && !this.started) {
        this.started = true;
        this.beginIntro();
      }
    };

    const face = loader.load(
      ROBOT_ASSET_BASE + "obj/face.jpg",
      texture => {
        texture.minFilter = THREE.LinearFilter;
        if (this.lens && this.lens.material) {
          this.lens.material.map = texture;
          this.lens.material.needsUpdate = true;
        }
        settle();
      },
      undefined,
      error => {
        console.warn("Robot face texture failed:", error);
        settle();
      }
    );

    loader.load(
      ROBOT_ASSET_BASE + "obj/texture.jpg",
      texture => {
        texture.minFilter = THREE.LinearFilter;
        if (this.body && this.body.children && this.body.children[0] && this.body.children[0].material) {
          this.body.children[0].material.map = texture;
          this.body.children[0].material.needsUpdate = true;
        }
        settle();
      },
      undefined,
      error => {
        console.warn("Robot body texture failed:", error);
        settle();
      }
    );

    // A slow texture server must not keep the model invisible indefinitely.
    window.setTimeout(() => {
      if (!this.started) {
        this.started = true;
        this.beginIntro();
      }
    }, 9000);
  }

  beginIntro() {
    if (!this.mesh) return;

    // It always enters from above the exact horizontal and vertical center.
    TweenMax.set(this.mesh.position, { x: 0, y: 15, z: 0 });
    TweenMax.set(this.mesh.rotation, { x: 0, y: rad(720), z: rad(720) });

    window.setTimeout(() => this.fallToGround(), 1000);
    window.setTimeout(() => this.wakeUp(), 3000);
  }

  fallToGround() {
    if (!this.mesh) return;
    TweenMax.to(this.mesh.position, 1.5, {
      x: 0, y: 0, ease: Bounce.easeOut
    });
    TweenMax.to(this.mesh.rotation, 2, {
      x: rad(randomBetween(-20, 0)),
      y: rad(randomBetween(-30, 30)),
      z: rad(randomBetween(-20, 20)),
      ease: Power2.easeOut
    });
  }

  wakeUp() {
    if (!this.mesh) return;

    TweenMax.to(this.mesh.position, 1.5, {
      x: 0, y: 0.65, ease: Power2.easeOut
    });
    TweenMax.to(this.mesh.rotation, 1, {
      x: 0, y: 0, z: 0, ease: Power2.easeOut
    });

    if (this.eyelidTop) {
      TweenMax.to(this.eyelidTop.rotation, 0.5, {
        x: rad(-75), ease: Power2.easeOut, delay: 1.5
      });
    }
    if (this.eyelidBottom) {
      TweenMax.to(this.eyelidBottom.rotation, 0.5, {
        x: rad(-100),
        ease: Power2.easeOut,
        delay: 1.5,
        onStart: () => { this.parameters.introComplete = true; }
      });
    }

    window.setTimeout(() => {
      this.startWandering();
      this.startThoughts();
    }, 2200);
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
    const duration = randomBetween(6, 11);

    TweenMax.to(this.mesh.position, duration, {
      x: targetX,
      y: targetY,
      ease: Power2.easeInOut,
      onComplete: () => {
        this.wanderTimer = window.setTimeout(
          () => this.wanderToRandomPoint(),
          randomBetween(800, 2400)
        );
      }
    });
    TweenMax.to(this.mesh.rotation, randomBetween(1.8, 3.2), {
      y: randomBetween(-0.22, 0.22),
      z: randomBetween(-0.12, 0.12),
      ease: Power2.easeInOut
    });
  }

  startThoughts() {
    this.thoughtTimer = window.setTimeout(() => this.showNextThought(), 1700);
  }

  showNextThought() {
    const display = document.getElementById("robot-voice-visual");
    const line = document.getElementById("robot-line");
    if (!display || !line) return;

    let index = Math.floor(Math.random() * this.thoughts.length);
    if (index === this.lastThought) index = (index + 1) % this.thoughts.length;
    this.lastThought = index;

    const message = this.thoughts[index];
    line.textContent = "";
    display.classList.add("is-visible", "is-typing");
    this.positionThought();

    let charIndex = 0;
    if (this.typeTimer) window.clearInterval(this.typeTimer);
    this.typeTimer = window.setInterval(() => {
      charIndex += 1;
      line.textContent = message.slice(0, charIndex);
      this.positionThought();

      if (charIndex >= message.length) {
        window.clearInterval(this.typeTimer);
        this.typeTimer = null;
        display.classList.remove("is-typing");
        this.thoughtTimer = window.setTimeout(() => {
          display.classList.remove("is-visible");
          this.thoughtTimer = window.setTimeout(
            () => this.showNextThought(), randomBetween(2600, 5200)
          );
        }, randomBetween(2200, 3500));
      }
    }, 75);
  }

  positionThought() {
    const display = document.getElementById("robot-voice-visual");
    const shadow = document.getElementById("robot-shadow");
    if (!this.mesh || !display) return;

    const point = this.mesh.position.clone();
    point.y += (this.modelSize ? this.modelSize.y * 0.55 : 2) + 1.2;
    point.project(this.camera);

    const robotX = (point.x * 0.5 + 0.5) * this.width;
    const robotY = (-point.y * 0.5 + 0.5) * this.height;
    const box = display.getBoundingClientRect();
    const left = robotX > this.width * 0.55
      ? robotX - box.width - 30
      : robotX + 30;
    const top = robotY - box.height - 12;

    display.style.left = Math.max(12, Math.min(this.width - box.width - 12, left)) + "px";
    display.style.top = Math.max(12, Math.min(this.height - box.height - 12, top)) + "px";

    if (shadow) {
      shadow.style.left = (robotX - 62) + "px";
      shadow.style.top = (robotY + 38) + "px";
    }
  }

  updateFlight() {
    if (!this.parameters || !this.models) return;
    this.parameters.coefficient += this.motion.flyingFrequency;
    const wave = Math.sin(Math.PI * this.parameters.coefficient);

    if (this.eye) this.eye.position.y = this.motion.eyeAmplitude * wave;
    this.models.position.y = this.parameters.height + wave * this.motion.modelAmplitude;

    if (this.eyelidTop && this.eyelidBottom) {
      this.eyelidTop.position.y = this.eyelidBottom.position.y =
        this.motion.eyelidAmplitude * wave;
    }
  }

  followMouse() {
    if (!this.parameters || !this.parameters.introComplete || !this.mesh) return;
    const delay = this.motion.reactionTime;

    if (this.eye) {
      TweenMax.to(this.eye.rotation, this.motion.speed, {
        x: this.mouse.y / 5, y: this.mouse.x / 3, delay
      });
    }
    if (this.eyelidTop && this.eyelidBottom) {
      TweenMax.to(this.eyelidTop.rotation, this.motion.speed, {
        y: this.mouse.x / 4,
        x: rad(-75 + this.motion.eyelidOpening) +
          (this.mouse.y - Math.abs(this.mouse.x)) / 10,
        delay
      });
      TweenMax.to(this.eyelidBottom.rotation, this.motion.speed, {
        y: this.mouse.x / 4,
        x: rad(-100 - this.motion.eyelidOpening) +
          (this.mouse.y + Math.abs(this.mouse.x)) / 10,
        delay
      });
    }
    TweenMax.to(this.mesh.rotation, this.motion.speed, {
      y: this.mouse.x / 2, x: -(this.mouse.y / 5), delay
    });
  }

  setPointerPosition(x, y) {
    this.mouse.x = x * 2 - 1;
    this.mouse.y = -(y * 2) + 1;
    this.followMouse();
  }

  onMouseMove(event) {
    this.setPointerPosition(event.clientX / window.innerWidth, event.clientY / window.innerHeight);
  }

  onParentMessage(event) {
    if (event.source !== window.parent || !event.data) return;

    if (event.data.type === "robot-pointer") {
      const x = Number(event.data.x);
      const y = Number(event.data.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        this.setPointerPosition(
          Math.max(0, Math.min(1, x)),
          Math.max(0, Math.min(1, y))
        );
      }
    }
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

  showError(message) {
    console.error(message);
    const display = document.getElementById("robot-voice-visual");
    const line = document.getElementById("robot-line");
    if (line) line.textContent = message;
    if (display) display.classList.add("is-visible");
  }

  render() {
    if (this.parameters && this.parameters.introComplete && this.motion.flying) {
      this.updateFlight();
    }
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
    if (this.mesh && this.parameters && this.parameters.introComplete) {
      this.positionThought();
    }
    requestAnimationFrame(this.render);
  }
}

window.addEventListener("load", () => {
  if (!window.THREE || !window.TweenMax || !window.Power2 || !window.Bounce) {
    const display = document.getElementById("robot-voice-visual");
    const line = document.getElementById("robot-line");
    if (line) line.textContent = "機器人動畫元件載入失敗。";
    if (display) display.classList.add("is-visible");
    return;
  }
  new FallingRobot();
}, { once: true });
