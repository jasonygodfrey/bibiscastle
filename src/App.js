import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export default function App() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / container.clientHeight,
      0.1,
      120000
    );
    camera.position.set(0, 1.6, 6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio * 1.25));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.65; // DARKENED EXPOSURE
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // Nighttime lighting - darker
    const ambient = new THREE.AmbientLight(0x111122, 0.25);
    const moon = new THREE.DirectionalLight(0x6688cc, 0.25);
    moon.position.set(-5, 8, -2);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.near = 1;
    moon.shadow.camera.far = 30;
    moon.shadow.camera.left = -10;
    moon.shadow.camera.right = 10;
    moon.shadow.camera.top = 10;
    moon.shadow.camera.bottom = -10;

    const fill = new THREE.DirectionalLight(0x553366, 0.05);
    fill.position.set(4, 4, 3);

    const back = new THREE.DirectionalLight(0x223344, 0.05);
    back.position.set(-2, 2, 5);

    scene.add(ambient, moon, fill, back);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 1, 0);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      1.2, // intensity
      0.8, // radius
      0.6  // threshold
    );
    composer.addPass(bloom);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    function sharpenTextures(root) {
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        materials.forEach((m) => {
          ["map", "metalnessMap", "roughnessMap", "normalMap", "emissiveMap", "aoMap", "specularMap"].forEach((k) => {
            const tex = m && m[k];
            if (tex && tex.isTexture) {
              tex.anisotropy = maxAniso;
              tex.generateMipmaps = true;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              tex.magFilter = THREE.LinearFilter;
              tex.needsUpdate = true;
            }
          });
        });
      });
    }

    function fitAndPlace(model, { fitSize = 2, shift = new THREE.Vector3() } = {}) {
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      model.position.sub(center);
      const maxDim = Math.max(size.x, size.y, size.z);
      const scale = fitSize / maxDim;
      model.scale.setScalar(scale);
      model.position.add(shift);
    }

    const skyTexture = new THREE.TextureLoader().load(`${process.env.PUBLIC_URL}/skybox.png`);
    skyTexture.colorSpace = THREE.SRGBColorSpace;
    const skyMaterial = new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, depthWrite: false });
    const skyGeometry = new THREE.SphereGeometry(1000, 64, 64);
    const skySphere = new THREE.Mesh(skyGeometry, skyMaterial);
    scene.add(skySphere);

    const loader = new GLTFLoader();

    loader.load(
      `${process.env.PUBLIC_URL}/forest/scene.gltf`,
      (gltf) => {
        const forest = gltf.scene;
        sharpenTextures(forest);
        fitAndPlace(forest, { fitSize: 20, shift: new THREE.Vector3(-10.2, -3, 2) });
        forest.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        scene.add(forest);
      },
      undefined,
      (err) => console.error("Forest load error:", err)
    );

    let dragonMixer = null;
    loader.load(
      `${process.env.PUBLIC_URL}/dragon/scene.gltf`,
      (gltf) => {
        const dragonScene = gltf.scene;
        const dragonGroup = new THREE.Group();

        sharpenTextures(dragonScene);
        fitAndPlace(dragonScene, { fitSize: 20, shift: new THREE.Vector3( -0.2, 8, -20) });
        dragonGroup.add(dragonScene);

        dragonGroup.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });

        scene.add(dragonGroup);

        if (gltf.animations.length > 0) {
          dragonMixer = new THREE.AnimationMixer(dragonScene);
          gltf.animations.forEach((clip) => {
            dragonMixer.clipAction(clip).play();
          });
        }
      },
      undefined,
      (err) => console.error("Dragon load error:", err)
    );

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: 0x0a0a11, roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -3;
    ground.receiveShadow = true;
    scene.add(ground);

    const clock = new THREE.Clock();
    let rafId;
    const animate = () => {
      const delta = clock.getDelta();
      if (dragonMixer) dragonMixer.update(delta * 0.05); //keep this 0.1
      controls.update();
      composer.render();
      rafId = requestAnimationFrame(animate);
    };
    animate();

    const onResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloom.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      if (renderer.domElement?.parentNode)
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      composer.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{ width: "100vw", height: "100vh", margin: 0, overflow: "hidden", background: "#000010" }}
    />
  );
}