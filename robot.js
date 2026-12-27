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
    this.onResize = this.onResize.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onParentMessage = this.onParentMessage.bind(this);
    this.render = this.render.bind(this);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("message", this.onParentMessage);

    this.scene = new THREE.Scene();
    this.mouse = new THREE.Vector2(0, 0);
    this.createRenderer();
    this.createCamera();
    this.createLights();
    this.createRobot();
    this.render();
  }

  createRenderer() {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
        this.models.position.multiplyScalar(-1);

        this.anchor = this.getCornerAnchor();
        this.mesh.position.set(this.anchor.x, this.anchor.y + 15, 0);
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

        this.loadTextures();
      },
      undefined,
      error => this.showError(error)
    );
  }

  loadTextures() {
    const loader = new THREE.TextureLoader();
    let loaded = 0;
    const done = () => {
      loaded += 1;
      if (loaded === 2 && !this.started) {
        this.started = true;
        this.beginIntro();
      }
    };

    loader.load(
      ROBOT_ASSET_BASE + "obj/face.jpg",
      texture => {
        texture.minFilter = THREE.LinearFilter;
        if (this.lens && this.lens.material) {
          this.lens.material.map = texture;
          this.lens.material.needsUpdate = true;
        }
        done();
      },
      undefined,
      error => { console.error("Robot face texture failed to load", error); done(); }
    );

    loader.load(
      ROBOT_ASSET_BASE + "obj/texture.jpg",
      texture => {
        texture.minFilter = THREE.LinearFilter;
        if (this.body && this.body.children && this.body.children[0] && this.body.children[0].material) {
          this.body.children[0].material.map = texture;
          this.body.children[0].material.needsUpdate = true;
        }
        done();
      },
      undefined,
      error => { console.error("Robot body texture failed to load", error); done(); }
    );
  }

  beginIntro() {
    const loading = document.getElementById("loading");
    if (loading) TweenMax.to(loading, 0.5, { opacity: 0, ease: Power2.easeOut });

    TweenMax.set(this.mesh.position, { x: this.anchor.x, y: this.anchor.y + 15 });
    TweenMax.set(this.mesh.rotation, { y: rad(720), z: rad(720) });

    window.setTimeout(() => this.fallToGround(), 1000);
    window.setTimeout(() => this.wakeUp(), 3000);
  }

  fallToGround() {
    TweenMax.to(this.mesh.position, 1.5, {
      x: this.anchor.x,
      y: this.anchor.y,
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
    TweenMax.to(this.mesh.position, 1.5, {
      x: this.anchor.x,
      y: this.anchor.y + 0.65,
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

  onParentMessage(event) {
    if (event.source !== window.parent || !event.data || event.data.type !== "robot-pointer") return;
    const x = Number(event.data.x);
    const y = Number(event.data.y);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      this.setPointerPosition(
        Math.max(0, Math.min(1, x)),
        Math.max(0, Math.min(1, y))
      );
    }
  }

  onResize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    if (this.mesh) {
      this.anchor = this.getCornerAnchor();
      this.mesh.position.x = this.anchor.x;
      if (this.parameters && this.parameters.introComplete) {
        this.mesh.position.y = this.anchor.y + 0.65;
      }
    }
  }

  showError(error) {
    console.error("3D robot failed to load:", error);
    const loading = document.getElementById("loading");
    if (loading) loading.textContent = "Robot could not be loaded";
  }

  render() {
    if (this.parameters && this.parameters.introComplete && this.motion.flying) {
      this.updateFlight();
    }
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.render);
  }
}

window.addEventListener("load", () => new FallingRobot(), { once: true });
