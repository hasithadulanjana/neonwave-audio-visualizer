import React, { useRef, useMemo, useEffect, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, Vignette, ChromaticAberration } from '@react-three/postprocessing';
import * as THREE from 'three';
import { AudioAnalyzer, IAudioAnalyzer } from '../services/audioService';
import { VisualizerType, ColorSettings } from '../types';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      mesh: any;
      shaderMaterial: any;
      points: any;
      bufferGeometry: any;
      bufferAttribute: any;
      pointsMaterial: any;
      ambientLight: any;
      pointLight: any;
      color: any;
      instancedMesh: any;
      boxGeometry: any;
      meshStandardMaterial: any;
      sphereGeometry: any;
      group: any;
      cylinderGeometry: any;
      torusGeometry: any;
      octahedronGeometry: any;
      lineSegments: any;
      edgesGeometry: any;
      lineBasicMaterial: any;
      icosahedronGeometry: any;
      planeGeometry: any;
    }
  }
}

interface SceneProps {
  analyzer: React.MutableRefObject<IAudioAnalyzer | null>;
  isListening: boolean;
  visualizerType: VisualizerType;
  colorSettings: ColorSettings;
}

// --- UTILS ---
const lerp = (start: number, end: number, t: number) => start * (1 - t) + end * t;

// ==========================================
// 1. NEON WAVE (Original)
// ==========================================
const WaveShaderMaterial = {
  uniforms: {
    uTime: { value: 0 },
    uColorLow: { value: new THREE.Color('#ff0055') },
    uColorMid: { value: new THREE.Color('#8800ff') },
    uColorHigh: { value: new THREE.Color('#00ccff') },
    uBass: { value: 0.0 },
    uMid: { value: 0.0 },
    uHigh: { value: 0.0 },
  },
  vertexShader: `
    uniform float uTime;
    uniform float uBass;
    uniform float uMid;
    varying vec2 vUv;
    varying float vElevation;
    
    // Simplex noise function
    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec3 permute(vec3 x) { return mod289(((x*34.0)+1.0)*x); }
    float snoise(vec2 v) {
      const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
      vec2 i  = floor(v + dot(v, C.yy) );
      vec2 x0 = v - i + dot(i, C.xx);
      vec2 i1;
      i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      vec4 x12 = x0.xyxy + C.xxzz;
      x12.xy -= i1;
      i = mod289(i);
      vec3 p = permute( permute( i.y + vec3(0.0, i1.y, 1.0 )) + i.x + vec3(0.0, i1.x, 1.0 ));
      vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
      m = m*m ;
      m = m*m ;
      vec3 x = 2.0 * fract(p * C.www) - 1.0;
      vec3 h = abs(x) - 0.5;
      vec3 ox = floor(x + 0.5);
      vec3 a0 = x - ox;
      m *= 1.79284291400159 - 0.85373472095314 * ( a0*a0 + h*h );
      vec3 g;
      g.x  = a0.x  * x0.x  + h.x  * x0.y;
      g.yz = a0.yz * x12.xz + h.yz * x12.yw;
      return 130.0 * dot(m, g);
    }

    void main() {
      vUv = uv;
      vec3 pos = position;
      float distortion = snoise(pos.xy * 0.5 + uTime * 0.2);
      float elevation = sin(pos.x * 2.0 + uTime) * cos(pos.y * 1.0 + uTime) * (0.5 + uMid);
      elevation += distortion * (uBass + 0.2);
      pos.z += elevation * 1.5;
      vElevation = pos.z;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uColorLow;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
    uniform float uHigh;
    varying vec2 vUv;
    varying float vElevation;

    void main() {
      vec3 color = mix(uColorLow, uColorMid, (vElevation + 1.0) * 0.5);
      color = mix(color, uColorHigh, uHigh * vElevation);
      float gridX = step(0.98, fract(vUv.x * 40.0));
      float gridY = step(0.98, fract(vUv.y * 40.0));
      float grid = max(gridX, gridY);
      color += vec3(grid) * (uHigh + 0.2);
      float alpha = 1.0 - smoothstep(0.0, 0.45, distance(vUv, vec2(0.5)));
      gl_FragColor = vec4(color, alpha);
    }
  `
};

const VisualizerWave = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const geometry = useMemo(() => new THREE.PlaneGeometry(16, 16, 128, 128), []);

  useFrame((state) => {
    if (!materialRef.current) return;
    const time = state.clock.getElapsedTime();
    materialRef.current.uniforms.uTime.value = time;
    
    if (analyzer.current) {
      const data = analyzer.current.getAudioData();
      materialRef.current.uniforms.uBass.value = lerp(materialRef.current.uniforms.uBass.value, data.bass * 1.5, 0.15);
      materialRef.current.uniforms.uMid.value = lerp(materialRef.current.uniforms.uMid.value, data.mid * 1.3, 0.15);
      materialRef.current.uniforms.uHigh.value = lerp(materialRef.current.uniforms.uHigh.value, data.high * 1.2, 0.15);
      
      const hue = (colorSettings.hue + time * colorSettings.colorSpeed) % 1;
      materialRef.current.uniforms.uColorLow.value.setHSL(hue, colorSettings.saturation, colorSettings.brightness * 0.8);
      materialRef.current.uniforms.uColorMid.value.setHSL((hue + 0.3) % 1, colorSettings.saturation, colorSettings.brightness);
      materialRef.current.uniforms.uColorHigh.value.setHSL((hue + 0.6) % 1, colorSettings.saturation, colorSettings.brightness * 1.2);
      
      if (meshRef.current) {
        meshRef.current.rotation.z = time * 0.05 + (data.bass * 0.3);
        meshRef.current.position.y = Math.sin(time * 0.5) * data.volume * 2;
      }
    }
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2.5, 0, 0]} geometry={geometry}>
      <shaderMaterial ref={materialRef} args={[WaveShaderMaterial]} transparent={true} side={THREE.DoubleSide} />
    </mesh>
  );
};

// ==========================================
// 2. CIRCULAR SPECTRUM
// ==========================================
const VisualizerSpectrum = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 64;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  
  useFrame((state) => {
    if (!meshRef.current || !analyzer.current) return;
    const data = analyzer.current.getAudioData();
    const time = state.clock.getElapsedTime();

    meshRef.current.rotation.y = time * 0.2 + data.volume * 0.5;
    meshRef.current.position.y = Math.sin(time) * data.bass * 2;

    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const radius = 5 + data.bass * 2;
        const freqIndex = Math.floor((i / count) * 40); 
        const value = data.frequency[freqIndex] / 255.0;

        const scaleY = 0.3 + (value * 10 * (1 + data.bass * 1.5)); 
        const wobble = Math.sin(time * 2 + i * 0.5) * data.mid * 0.5;
        
        dummy.position.set(
          Math.cos(angle) * (radius + wobble), 
          scaleY / 2 - 2, 
          Math.sin(angle) * (radius + wobble)
        );
        dummy.rotation.y = -angle + time * data.high;
        dummy.scale.set(0.3, scaleY, 0.3);
        dummy.updateMatrix();
        
        meshRef.current.setMatrixAt(i, dummy.matrix);
        
        const color = new THREE.Color();
        const hue = (colorSettings.hue + i/count + time * colorSettings.colorSpeed) % 1;
        color.setHSL(hue, colorSettings.saturation, colorSettings.brightness * (0.5 + value * 0.5));
        meshRef.current.setColorAt(i, color);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.1} metalness={0.8} />
    </instancedMesh>
  );
};

// ==========================================
// 3. REACTIVE NOISE SPHERE
// ==========================================
const SphereShader = {
  uniforms: {
    uTime: { value: 0 },
    uBass: { value: 0 },
    uColor: { value: new THREE.Color('#ff0000') }
  },
  vertexShader: `
    uniform float uTime;
    uniform float uBass;
    varying vec3 vNormal;
    varying float vDisplacement;

    // Classic Perlin 3D Noise 
    vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
    vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
    float cnoise(vec3 P){
      vec3 Pi0 = floor(P); // Integer part
      vec3 Pi1 = Pi0 + vec3(1.0); // Integer part + 1
      Pi0 = mod(Pi0, 289.0);
      Pi1 = mod(Pi1, 289.0);
      vec3 Pf0 = fract(P); // Fractional part
      vec3 Pf1 = Pf0 - vec3(1.0); // Fractional part - 1.0
      vec4 ix = vec4(Pi0.x, Pi1.x, Pi0.x, Pi1.x);
      vec4 iy = vec4(Pi0.y, Pi0.y, Pi1.y, Pi1.y);
      vec4 iz0 = Pi0.zzzz;
      vec4 iz1 = Pi1.zzzz;

      vec4 ixy = permute(permute(ix) + iy);
      vec4 ixy0 = permute(ixy + iz0);
      vec4 ixy1 = permute(ixy + iz1);

      vec4 gx0 = ixy0 / 7.0;
      vec4 gy0 = fract(floor(gx0) / 7.0) - 0.5;
      gx0 = fract(gx0);
      vec4 gz0 = vec4(0.5) - abs(gx0) - abs(gy0);
      vec4 sz0 = step(gz0, vec4(0.0));
      gx0 -= sz0 * (step(0.0, gx0) - 0.5);
      gy0 -= sz0 * (step(0.0, gy0) - 0.5);

      vec4 gx1 = ixy1 / 7.0;
      vec4 gy1 = fract(floor(gx1) / 7.0) - 0.5;
      gx1 = fract(gx1);
      vec4 gz1 = vec4(0.5) - abs(gx1) - abs(gy1);
      vec4 sz1 = step(gz1, vec4(0.0));
      gx1 -= sz1 * (step(0.0, gx1) - 0.5);
      gy1 -= sz1 * (step(0.0, gy1) - 0.5);

      vec3 g000 = vec3(gx0.x,gy0.x,gz0.x);
      vec3 g100 = vec3(gx0.y,gy0.y,gz0.y);
      vec3 g010 = vec3(gx0.z,gy0.z,gz0.z);
      vec3 g110 = vec3(gx0.w,gy0.w,gz0.w);
      vec3 g001 = vec3(gx1.x,gy1.x,gz1.x);
      vec3 g101 = vec3(gx1.y,gy1.y,gz1.y);
      vec3 g011 = vec3(gx1.z,gy1.z,gz1.z);
      vec3 g111 = vec3(gx1.w,gy1.w,gz1.w);

      vec4 norm0 = taylorInvSqrt(vec4(dot(g000, g000), dot(g010, g010), dot(g100, g100), dot(g110, g110)));
      g000 *= norm0.x;
      g010 *= norm0.y;
      g100 *= norm0.z;
      g110 *= norm0.w;
      vec4 norm1 = taylorInvSqrt(vec4(dot(g001, g001), dot(g011, g011), dot(g101, g101), dot(g111, g111)));
      g001 *= norm1.x;
      g011 *= norm1.y;
      g101 *= norm1.z;
      g111 *= norm1.w;

      float n000 = dot(g000, Pf0);
      float n100 = dot(g100, vec3(Pf1.x, Pf0.yz));
      float n010 = dot(g010, vec3(Pf0.x, Pf1.y, Pf0.z));
      float n110 = dot(g110, vec3(Pf0.x, Pf1.y, Pf1.z));
      float n001 = dot(g001, vec3(Pf1.x, Pf0.y, Pf1.z)); // Fixed indexing from generic implementation
      float n101 = dot(g101, vec3(Pf1.x, Pf1.y, Pf0.z));
      float n011 = dot(g011, vec3(Pf0.x, Pf1.yz));
      float n111 = dot(g111, Pf1);

      vec3 fade_xyz = Pf0 * Pf0 * Pf0 * (Pf0 * (Pf0 * 6.0 - 15.0) + 10.0);
      vec4 n_z = mix(vec4(n000, n100, n010, n110), vec4(n001, n101, n011, n111), fade_xyz.z);
      vec2 n_yz = mix(n_z.xy, n_z.zw, fade_xyz.y);
      float n_xyz = mix(n_yz.x, n_yz.y, fade_xyz.x); 
      return 2.2 * n_xyz;
    }

    void main() {
      vNormal = normal;
      float noise = cnoise(position * 2.0 + uTime);
      vDisplacement = noise;
      vec3 newPos = position + normal * noise * (0.2 + uBass * 0.8);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(newPos, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uColor;
    varying vec3 vNormal;
    varying float vDisplacement;
    
    void main() {
      float intensity = dot(vNormal, vec3(0, 0, 1));
      vec3 color = uColor + vec3(vDisplacement * 0.5);
      gl_FragColor = vec4(color * intensity + 0.2, 1.0);
    }
  `
};

const VisualizerSphere = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const materialRef = useRef<THREE.ShaderMaterial>(null);
    const meshRef = useRef<THREE.Mesh>(null);
    
    useFrame((state) => {
        if (!materialRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        materialRef.current.uniforms.uTime.value = time * (1 + data.volume);
        materialRef.current.uniforms.uBass.value = lerp(materialRef.current.uniforms.uBass.value, data.bass * 2, 0.2);
        
        const hue = (colorSettings.hue + time * colorSettings.colorSpeed + data.high * 0.5) % 1;
        materialRef.current.uniforms.uColor.value.setHSL(hue, colorSettings.saturation, colorSettings.brightness + data.mid * 0.3);
        
        if (meshRef.current) {
          meshRef.current.rotation.x = time * 0.1 + data.mid * 0.5;
          meshRef.current.rotation.y = time * 0.15 + data.high * 0.5;
          const scale = 1 + data.bass * 0.3;
          meshRef.current.scale.set(scale, scale, scale);
        }
    });

    return (
        <mesh ref={meshRef} position={[0,0,0]}>
            <sphereGeometry args={[2.5, 64, 64]} />
            <shaderMaterial ref={materialRef} args={[SphereShader]} />
        </mesh>
    );
};

// ==========================================
// 4. NEON TUNNEL
// ==========================================
const VisualizerTunnel = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const groupRef = useRef<THREE.Group>(null);
    const count = 20;

    useFrame((state) => {
        if (!groupRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const speed = 0.1 + data.volume * 0.5 + data.bass * 0.3;
        
        groupRef.current.children.forEach((child: any, i) => {
            child.position.z += speed;
            if (child.position.z > 5) {
                child.position.z = -20;
            }
            const scale = 1 + data.bass * 0.5 + Math.sin(state.clock.elapsedTime * 2 + i) * data.mid * 0.3;
            child.scale.set(scale, scale, 1);
            child.rotation.z += (0.02 + data.high * 0.1) * (i % 2 === 0 ? 1 : -1);
            
            if(child.material) {
                 const hue = (colorSettings.hue + state.clock.elapsedTime * colorSettings.colorSpeed + i * 0.05 + data.volume) % 1;
                 child.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness + data.high * 0.3);
                 child.material.emissiveIntensity = 1 + data.volume * 2;
            }
        });
        
        groupRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.5) * data.mid * 0.5;
    });

    const rings = useMemo(() => {
        return new Array(count).fill(0).map((_, i) => (
             <mesh key={i} position={[0, 0, -i * (25/count)]} rotation={[0,0,0]}>
                 <torusGeometry args={[3, 0.08, 16, 100]} />
                 <meshStandardMaterial emissiveIntensity={2} toneMapped={false} />
             </mesh>
        ));
    }, []);

    return <group ref={groupRef}>{rings}</group>;
};


// ==========================================
// 5. HEX GRID
// ==========================================
const VisualizerHexGrid = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const meshRef = useRef<THREE.InstancedMesh>(null);
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const countX = 20;
    const countY = 20;
    const count = countX * countY;

    useFrame((state) => {
        if(!meshRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();

        let i = 0;
        for(let x = 0; x < countX; x++) {
            for(let y = 0; y < countY; y++) {
                const xPos = (x - countX/2) * 1.0;
                const zPos = (y - countY/2) * 0.9 + (x % 2) * 0.45;
                
                const dist = Math.sqrt(xPos*xPos + zPos*zPos);
                
                const wave = Math.sin(dist * 0.5 - time * 3) * (1 + data.bass * 2);
                const ripple = Math.cos(dist * 0.3 + time * 2) * data.mid * 0.5;
                const yPos = (wave + ripple) * 0.8 - 2;

                dummy.position.set(xPos, yPos, zPos);
                const scaleY = 1 + Math.abs(wave) * 0.5 + data.high * 0.5;
                dummy.scale.set(0.95, scaleY, 0.95);
                dummy.rotation.y = time * 0.5 + data.volume;
                dummy.updateMatrix();
                meshRef.current.setMatrixAt(i, dummy.matrix);
                
                const color = new THREE.Color();
                const hue = (colorSettings.hue + dist * 0.1 - time * colorSettings.colorSpeed + data.volume) % 1;
                color.setHSL(hue, colorSettings.saturation, colorSettings.brightness * (0.7 + wave * 0.3 + data.high * 0.3));
                meshRef.current.setColorAt(i, color);
                i++;
            }
        }
        meshRef.current.instanceMatrix.needsUpdate = true;
        if(meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
    });

    return (
        <instancedMesh ref={meshRef} args={[undefined, undefined, count]} rotation={[0.4, 0, 0]}>
            <cylinderGeometry args={[0.5, 0.5, 0.2, 6]} />
            <meshStandardMaterial metalness={0.8} roughness={0.2} />
        </instancedMesh>
    );
};


// ==========================================
// 6. FLOATING CRYSTALS
// ==========================================
const VisualizerCrystals = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const groupRef = useRef<THREE.Group>(null);
    const geometry = useMemo(() => new THREE.OctahedronGeometry(1), []);
    
    const crystals = useMemo(() => {
        return new Array(50).fill(0).map(() => ({
            position: [
                (Math.random() - 0.5) * 20,
                (Math.random() - 0.5) * 10,
                (Math.random() - 0.5) * 10
            ] as [number, number, number],
            scale: Math.random() * 0.5 + 0.2,
            rotationSpeed: Math.random() * 0.02,
            orbitSpeed: Math.random() * 0.5 + 0.2,
            orbitRadius: Math.random() * 2
        }));
    }, []);

    useFrame((state) => {
        if (!groupRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();

        groupRef.current.children.forEach((child: any, i) => {
            const info = crystals[i];
            
            child.rotation.x += (info.rotationSpeed + data.high * 0.1) * (1 + data.volume);
            child.rotation.y += (info.rotationSpeed + data.mid * 0.1) * (1 + data.volume);
            
            const orbit = Math.sin(time * info.orbitSpeed + i) * info.orbitRadius * (1 + data.bass);
            child.position.x = info.position[0] + orbit;
            child.position.y = info.position[1] + Math.cos(time * info.orbitSpeed + i) * info.orbitRadius * data.mid;
            
            const s = info.scale * (1 + data.bass * 1.5 + data.high * 0.5);
            child.scale.set(s, s, s);
            
            if (child.material) {
                const hue = (colorSettings.hue + time * colorSettings.colorSpeed + i * 0.1 + data.volume * 0.5) % 1;
                child.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness + data.high * 0.3);
                child.material.emissiveIntensity = (1 + data.volume * 3) * (1 + data.bass);
            }
        });
        
        groupRef.current.rotation.y = time * 0.1 + data.volume * 0.2;
        groupRef.current.rotation.x = Math.sin(time * 0.3) * data.mid * 0.3;
    });

    return (
        <group ref={groupRef}>
            {crystals.map((c, i) => (
                <mesh key={i} position={c.position} geometry={geometry}>
                    <meshStandardMaterial flatShading emissive="#ffffff" />
                </mesh>
            ))}
        </group>
    );
};

// ==========================================
// 7. HEARTBEAT
// ==========================================
const VisualizerHeartbeat = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const groupRef = useRef<THREE.Group>(null);
    
    const heartShape = useMemo(() => {
        const shape = new THREE.Shape();
        const x = 0, y = 0;
        shape.moveTo(x, y);
        shape.bezierCurveTo(x, y - 0.3, x - 0.6, y - 0.3, x - 0.6, y);
        shape.bezierCurveTo(x - 0.6, y + 0.3, x - 0.3, y + 0.6, x, y + 1);
        shape.bezierCurveTo(x + 0.3, y + 0.6, x + 0.6, y + 0.3, x + 0.6, y);
        shape.bezierCurveTo(x + 0.6, y - 0.3, x, y - 0.3, x, y);
        
        const extrudeSettings = { depth: 0.3, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 3 };
        return new THREE.ExtrudeGeometry(shape, extrudeSettings);
    }, []);

    const hearts = useMemo(() => [
        { scale: 3, position: [0, 0, 0], delay: 0 },
        { scale: 2, position: [-8, 5, -3], delay: 0.3 },
        { scale: 1.5, position: [7, -4, -5], delay: 0.6 },
        { scale: 2.5, position: [-6, -6, -2], delay: 0.9 },
        { scale: 1.8, position: [9, 4, -6], delay: 1.2 },
        { scale: 1.2, position: [3, 7, -4], delay: 1.5 },
        { scale: 2.2, position: [-9, 2, -7], delay: 1.8 },
        { scale: 1.6, position: [5, -7, -3], delay: 2.1 },
    ], []);

    useFrame((state) => {
        if (!groupRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        groupRef.current.children.forEach((child: any, i) => {
            const heart = hearts[i];
            const beatScale = 1 + data.bass * 1.5 + data.volume * 0.8;
            const finalScale = heart.scale * beatScale * colorSettings.effectScale;
            child.scale.set(finalScale, finalScale, finalScale);
            
            child.rotation.y = time * 0.3;
            child.rotation.z = Math.PI + Math.sin(time * 2 + heart.delay) * 0.1 * data.mid;
            
            const hue = (colorSettings.hue + time * colorSettings.colorSpeed + i * 0.1 + data.bass * 0.3) % 1;
            child.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness + data.volume * 0.3);
            child.material.emissiveIntensity = (1 + data.bass * 3 + data.volume * 2) * (1 - i * 0.2);
        });
    });

    return (
        <group ref={groupRef}>
            {hearts.map((heart, i) => (
                <mesh key={i} geometry={heartShape} position={heart.position as [number, number, number]}>
                    <meshStandardMaterial emissive="#ff0055" metalness={0.3} roughness={0.2} />
                </mesh>
            ))}
        </group>
    );
};

// ==========================================
// 8. NEON COSMIC TIDE
// ==========================================
const VisualizerCosmicTide = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const oceanRef = useRef<THREE.Mesh>(null);
    const sunRef = useRef<THREE.Mesh>(null);
    const particlesRef = useRef<THREE.Points>(null);
    
    const oceanGeometry = useMemo(() => new THREE.PlaneGeometry(50, 50, 100, 100), []);
    const particleCount = 500;
    const particlePositions = useMemo(() => {
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 40;
            positions[i * 3 + 1] = Math.random() * 10;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 40;
        }
        return positions;
    }, []);

    useFrame((state) => {
        if (!oceanRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        const positions = oceanGeometry.attributes.position.array as Float32Array;
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 2];
            const dist = Math.sqrt(x * x + z * z);
            positions[i + 1] = Math.sin(dist * 0.2 - time * 2) * (1 + data.bass * 3) + 
                              Math.cos(x * 0.3 + time) * data.mid * 2;
        }
        oceanGeometry.attributes.position.needsUpdate = true;
        
        if (oceanRef.current.material instanceof THREE.MeshStandardMaterial) {
            const hue = (colorSettings.hue + time * colorSettings.colorSpeed) % 1;
            oceanRef.current.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness);
            oceanRef.current.material.emissiveIntensity = 1 + data.volume * 2;
        }
        
        if (sunRef.current) {
            const scale = 1 + data.bass * 0.5;
            sunRef.current.scale.set(scale, scale, scale);
            if (sunRef.current.material instanceof THREE.MeshStandardMaterial) {
                sunRef.current.material.emissiveIntensity = 2 + data.volume * 3;
            }
        }
        
        if (particlesRef.current) {
            particlesRef.current.rotation.y = time * 0.1;
            const particlePos = particlesRef.current.geometry.attributes.position.array as Float32Array;
            for (let i = 0; i < particleCount; i++) {
                particlePos[i * 3 + 1] += data.high * 0.5;
                if (particlePos[i * 3 + 1] > 15) particlePos[i * 3 + 1] = 0;
            }
            particlesRef.current.geometry.attributes.position.needsUpdate = true;
        }
    });

    return (
        <group>
            <mesh ref={oceanRef} geometry={oceanGeometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, -5, 0]}>
                <meshStandardMaterial color="#8800ff" emissive="#00ccff" metalness={0.8} roughness={0.2} />
            </mesh>
            <mesh ref={sunRef} position={[0, 0, -30]}>
                <sphereGeometry args={[5, 32, 32]} />
                <meshStandardMaterial color="#ff0055" emissive="#ff00ff" />
            </mesh>
            <points ref={particlesRef}>
                <bufferGeometry>
                    <bufferAttribute attach="attributes-position" count={particleCount} array={particlePositions} itemSize={3} />
                </bufferGeometry>
                <pointsMaterial size={0.2} color="#00ffff" transparent opacity={0.8} />
            </points>
        </group>
    );
};

// ==========================================
// 9. HYPER-GRID AURORA PULSE
// ==========================================
const VisualizerHyperGrid = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const gridRef = useRef<THREE.Mesh>(null);
    const pillarsRef = useRef<THREE.InstancedMesh>(null);
    const pillarCount = 50;
    const dummy = useMemo(() => new THREE.Object3D(), []);

    useFrame((state) => {
        if (!gridRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        const positions = (gridRef.current.geometry as THREE.PlaneGeometry).attributes.position.array as Float32Array;
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 2];
            positions[i + 1] = Math.sin(x * 0.3 + time) * data.bass * 5;
        }
        gridRef.current.geometry.attributes.position.needsUpdate = true;
        
        if (pillarsRef.current) {
            for (let i = 0; i < pillarCount; i++) {
                const angle = (i / pillarCount) * Math.PI * 2;
                const radius = 15;
                dummy.position.set(Math.cos(angle) * radius, data.mid * 5, Math.sin(angle) * radius);
                dummy.scale.set(0.5, 1 + data.mid * 3, 0.5);
                dummy.updateMatrix();
                pillarsRef.current.setMatrixAt(i, dummy.matrix);
            }
            pillarsRef.current.instanceMatrix.needsUpdate = true;
        }
    });

    return (
        <group>
            <mesh ref={gridRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -5, 0]}>
                <planeGeometry args={[50, 50, 50, 50]} />
                <meshStandardMaterial color="#00ffff" emissive="#ff00ff" wireframe metalness={0.9} />
            </mesh>
            <instancedMesh ref={pillarsRef} args={[undefined, undefined, pillarCount]}>
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color="#ff00ff" emissive="#00ffff" />
            </instancedMesh>
        </group>
    );
};

// ==========================================
// 10. CYBERSTORM ENERGY SPIRAL
// ==========================================
const VisualizerCyberstorm = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const groupRef = useRef<THREE.Group>(null);
    const segments = 20;

    useFrame((state) => {
        if (!groupRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        groupRef.current.children.forEach((child: any, i) => {
            child.position.z += (0.5 + data.volume * 2 + data.bass);
            if (child.position.z > 10) child.position.z = -50;
            
            const scale = 1 + data.bass * 0.8 + Math.sin(time * 3 + i) * data.mid * 0.5;
            child.scale.set(scale, scale, 1);
            child.rotation.z += (0.02 + data.high * 0.1);
            
            if (child.material) {
                const hue = (colorSettings.hue + i * 0.05 + time * colorSettings.colorSpeed) % 1;
                child.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness);
                child.material.emissiveIntensity = 1 + data.volume * 2;
            }
        });
    });

    return (
        <group ref={groupRef}>
            {Array.from({ length: segments }).map((_, i) => (
                <mesh key={i} position={[0, 0, -i * 3]}>
                    <torusGeometry args={[3 + i * 0.2, 0.1, 16, 100]} />
                    <meshStandardMaterial color="#00ffff" emissive="#ff00ff" />
                </mesh>
            ))}
        </group>
    );
};

// ==========================================
// 11. NEON BLOOM FRACTAL FOREST
// ==========================================
const VisualizerFractalForest = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const groupRef = useRef<THREE.Group>(null);
    const treeCount = 30;

    useFrame((state) => {
        if (!groupRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        groupRef.current.children.forEach((child: any, i) => {
            const scale = 1 + data.bass * 0.5 + Math.sin(time * 2 + i) * data.mid * 0.3;
            child.scale.set(scale, scale, scale);
            child.rotation.y = time * 0.2 + i;
            
            if (child.material) {
                const hue = (colorSettings.hue + i * 0.1 + time * colorSettings.colorSpeed) % 1;
                child.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness);
                child.material.emissiveIntensity = 1 + data.volume * 2;
            }
        });
        
        groupRef.current.rotation.y = time * 0.1;
    });

    return (
        <group ref={groupRef}>
            {Array.from({ length: treeCount }).map((_, i) => {
                const angle = (i / treeCount) * Math.PI * 2;
                const radius = 10;
                return (
                    <mesh key={i} position={[Math.cos(angle) * radius, 0, Math.sin(angle) * radius]}>
                        <octahedronGeometry args={[1, 2]} />
                        <meshStandardMaterial color="#ff00ff" emissive="#00ffff" />
                    </mesh>
                );
            })}
        </group>
    );
};

// ==========================================
// 12. RETROWAVE PLASMA SUN CORE
// ==========================================
const VisualizerPlasmaSun = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const sunRef = useRef<THREE.Mesh>(null);
    const particlesRef = useRef<THREE.Points>(null);
    const particleCount = 1000;
    
    const particlePositions = useMemo(() => {
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
            const radius = Math.random() * 10;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.random() * Math.PI;
            positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
            positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
            positions[i * 3 + 2] = radius * Math.cos(phi);
        }
        return positions;
    }, []);

    useFrame((state) => {
        if (!sunRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        const scale = 1 + data.bass * 1.5;
        sunRef.current.scale.set(scale, scale, scale);
        sunRef.current.rotation.y = time * 0.5;
        
        if (sunRef.current.material instanceof THREE.MeshStandardMaterial) {
            const hue = (colorSettings.hue + time * colorSettings.colorSpeed + data.bass * 0.3) % 1;
            sunRef.current.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness);
            sunRef.current.material.emissiveIntensity = 2 + data.volume * 4;
        }
        
        if (particlesRef.current) {
            particlesRef.current.rotation.y = time * 0.3;
            const scale = 1 + data.mid * 2;
            particlesRef.current.scale.set(scale, scale, scale);
        }
    });

    return (
        <group>
            <mesh ref={sunRef}>
                <icosahedronGeometry args={[3, 3]} />
                <meshStandardMaterial color="#ff6600" emissive="#ff00ff" metalness={0.5} roughness={0.3} />
            </mesh>
            <points ref={particlesRef}>
                <bufferGeometry>
                    <bufferAttribute attach="attributes-position" count={particleCount} array={particlePositions} itemSize={3} />
                </bufferGeometry>
                <pointsMaterial size={0.1} color="#ffff00" transparent opacity={0.6} />
            </points>
            <mesh position={[0, -10, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[100, 100]} />
                <meshStandardMaterial color="#000000" metalness={1} roughness={0} />
            </mesh>
        </group>
    );
};

// ==========================================
// 13. QUANTUM NEON BLOOM
// ==========================================
const VisualizerQuantumBloom = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const groupRef = useRef<THREE.Group>(null);
    const flowerCount = 20;

    useFrame((state) => {
        if (!groupRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        groupRef.current.children.forEach((child: any, i) => {
            const scale = 1 + data.bass * 1.2 + Math.sin(time * 2 + i) * data.mid * 0.4;
            child.scale.set(scale, scale, scale);
            child.rotation.y = time * 0.3 + i * 0.5;
            child.rotation.z = Math.sin(time + i) * data.high * 0.5;
            
            if (child.material) {
                const hue = (colorSettings.hue + i * 0.15 + time * colorSettings.colorSpeed) % 1;
                child.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness + data.volume * 0.3);
                child.material.emissiveIntensity = 1.5 + data.volume * 2.5;
            }
        });
    });

    return (
        <group ref={groupRef}>
            {Array.from({ length: flowerCount }).map((_, i) => {
                const angle = (i / flowerCount) * Math.PI * 2;
                const radius = 8 + (i % 3) * 3;
                return (
                    <mesh key={i} position={[Math.cos(angle) * radius, Math.sin(i) * 2, Math.sin(angle) * radius]}>
                        <icosahedronGeometry args={[1.5, 1]} />
                        <meshStandardMaterial color="#ff00ff" emissive="#00ffff" />
                    </mesh>
                );
            })}
        </group>
    );
};

// ==========================================
// 14. DUAL SUNS (NEON ECLIPSE ENGINE)
// ==========================================
const VisualizerDualSuns = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const sun1Ref = useRef<THREE.Mesh>(null);
    const sun2Ref = useRef<THREE.Mesh>(null);
    const particlesRef = useRef<THREE.Points>(null);
    
    const particleCount = 800;
    const particlePositions = useMemo(() => {
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 30;
            positions[i * 3 + 1] = (Math.random() - 0.5) * 30;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 30;
        }
        return positions;
    }, []);

    useFrame((state) => {
        if (!sun1Ref.current || !sun2Ref.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        const angle = time * 0.5;
        const radius = 8;
        sun1Ref.current.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
        sun2Ref.current.position.set(-Math.cos(angle) * radius, 0, -Math.sin(angle) * radius);
        
        const scale1 = 1 + data.bass * 1.5;
        const scale2 = 1 + data.mid * 1.5;
        sun1Ref.current.scale.set(scale1, scale1, scale1);
        sun2Ref.current.scale.set(scale2, scale2, scale2);
        
        if (sun1Ref.current.material instanceof THREE.MeshStandardMaterial) {
            sun1Ref.current.material.emissiveIntensity = 2 + data.bass * 3;
        }
        if (sun2Ref.current.material instanceof THREE.MeshStandardMaterial) {
            sun2Ref.current.material.emissiveIntensity = 2 + data.mid * 3;
        }
        
        if (particlesRef.current) {
            particlesRef.current.rotation.y = time * 0.2;
        }
    });

    return (
        <group>
            <mesh ref={sun1Ref}>
                <sphereGeometry args={[3, 32, 32]} />
                <meshStandardMaterial color="#00ccff" emissive="#0088ff" />
            </mesh>
            <mesh ref={sun2Ref}>
                <sphereGeometry args={[3, 32, 32]} />
                <meshStandardMaterial color="#ff6600" emissive="#ff3300" />
            </mesh>
            <points ref={particlesRef}>
                <bufferGeometry>
                    <bufferAttribute attach="attributes-position" count={particleCount} array={particlePositions} itemSize={3} />
                </bufferGeometry>
                <pointsMaterial size={0.15} color="#ffff00" transparent opacity={0.7} />
            </points>
        </group>
    );
};

// ==========================================
// 15. NEON PHOENIX
// ==========================================
const VisualizerNeonPhoenix = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const phoenixRef = useRef<THREE.Group>(null);
    const particlesRef = useRef<THREE.Points>(null);
    
    const particleCount = 600;
    const particlePositions = useMemo(() => {
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
            const angle = (i / particleCount) * Math.PI * 4;
            const radius = Math.random() * 5;
            positions[i * 3] = Math.cos(angle) * radius;
            positions[i * 3 + 1] = Math.sin(angle) * radius - 5;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 2;
        }
        return positions;
    }, []);

    useFrame((state) => {
        if (!phoenixRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        phoenixRef.current.position.y = Math.sin(time * 0.5) * 2;
        phoenixRef.current.rotation.y = time * 0.3;
        
        const scale = 1 + data.bass * 0.8;
        phoenixRef.current.scale.set(scale, scale, scale);
        
        if (particlesRef.current) {
            const positions = particlesRef.current.geometry.attributes.position.array as Float32Array;
            for (let i = 0; i < particleCount; i++) {
                positions[i * 3 + 1] += data.high * 0.3;
                if (positions[i * 3 + 1] > 10) positions[i * 3 + 1] = -5;
            }
            particlesRef.current.geometry.attributes.position.needsUpdate = true;
        }
    });

    return (
        <group ref={phoenixRef}>
            <mesh position={[0, 0, 0]}>
                <sphereGeometry args={[1.5, 16, 16]} />
                <meshStandardMaterial color="#ff6600" emissive="#ff3300" />
            </mesh>
            <mesh position={[-3, 0, 0]} rotation={[0, 0, Math.PI / 4]}>
                <boxGeometry args={[5, 0.5, 0.2]} />
                <meshStandardMaterial color="#ff00ff" emissive="#ff0088" />
            </mesh>
            <mesh position={[3, 0, 0]} rotation={[0, 0, -Math.PI / 4]}>
                <boxGeometry args={[5, 0.5, 0.2]} />
                <meshStandardMaterial color="#ff00ff" emissive="#ff0088" />
            </mesh>
            <points ref={particlesRef}>
                <bufferGeometry>
                    <bufferAttribute attach="attributes-position" count={particleCount} array={particlePositions} itemSize={3} />
                </bufferGeometry>
                <pointsMaterial size={0.2} color="#ffaa00" transparent opacity={0.8} />
            </points>
        </group>
    );
};

// ==========================================
// 16. WORMHOLE (RETROVOID)
// ==========================================
const VisualizerWormhole = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const groupRef = useRef<THREE.Group>(null);
    const ringCount = 30;

    useFrame((state) => {
        if (!groupRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        groupRef.current.children.forEach((child: any, i) => {
            child.position.z += (1 + data.volume * 2);
            if (child.position.z > 10) child.position.z = -60;
            
            const scale = 1 + data.bass * 0.5 - i * 0.02;
            child.scale.set(scale, scale, 1);
            child.rotation.z = time * 0.5 + i * 0.1;
            
            if (child.material) {
                const hue = (colorSettings.hue + i * 0.03 + time * colorSettings.colorSpeed) % 1;
                child.material.color.setHSL(hue, colorSettings.saturation, colorSettings.brightness);
                child.material.emissiveIntensity = 1 + data.volume * 2;
            }
        });
    });

    return (
        <group ref={groupRef}>
            {Array.from({ length: ringCount }).map((_, i) => (
                <mesh key={i} position={[0, 0, -i * 2.5]}>
                    <torusGeometry args={[2 + i * 0.1, 0.15, 16, 100]} />
                    <meshStandardMaterial color="#00ffff" emissive="#ff00ff" />
                </mesh>
            ))}
        </group>
    );
};

// ==========================================
// 17. SAKURA STORM
// ==========================================
const VisualizerSakuraStorm = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const particlesRef = useRef<THREE.Points>(null);
    const particleCount = 1000;
    
    const particlePositions = useMemo(() => {
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 40;
            positions[i * 3 + 1] = Math.random() * 20 - 5;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 40;
        }
        return positions;
    }, []);

    useFrame((state) => {
        if (!particlesRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        const positions = particlesRef.current.geometry.attributes.position.array as Float32Array;
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] += Math.sin(time + i) * data.mid * 0.1;
            positions[i * 3 + 1] -= 0.05 + data.bass * 0.2;
            positions[i * 3 + 2] += Math.cos(time + i) * data.high * 0.1;
            
            if (positions[i * 3 + 1] < -10) {
                positions[i * 3 + 1] = 15;
                positions[i * 3] = (Math.random() - 0.5) * 40;
                positions[i * 3 + 2] = (Math.random() - 0.5) * 40;
            }
        }
        particlesRef.current.geometry.attributes.position.needsUpdate = true;
        particlesRef.current.rotation.y = time * 0.1;
    });

    return (
        <points ref={particlesRef}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" count={particleCount} array={particlePositions} itemSize={3} />
            </bufferGeometry>
            <pointsMaterial size={0.3} color="#ffaacc" transparent opacity={0.9} />
        </points>
    );
};

// ==========================================
// 18. COSMIC WHALE
// ==========================================
const VisualizerCosmicWhale = ({ analyzer, colorSettings }: { analyzer: React.MutableRefObject<IAudioAnalyzer | null>, colorSettings: ColorSettings }) => {
    const whaleRef = useRef<THREE.Group>(null);
    const particlesRef = useRef<THREE.Points>(null);
    
    const particleCount = 300;
    const particlePositions = useMemo(() => {
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 20;
            positions[i * 3 + 1] = (Math.random() - 0.5) * 10;
            positions[i * 3 + 2] = Math.random() * -20;
        }
        return positions;
    }, []);

    useFrame((state) => {
        if (!whaleRef.current || !analyzer.current) return;
        const data = analyzer.current.getAudioData();
        const time = state.clock.getElapsedTime();
        
        whaleRef.current.position.y = Math.sin(time * 0.3) * 3;
        whaleRef.current.position.x = Math.cos(time * 0.2) * 5;
        whaleRef.current.rotation.z = Math.sin(time * 0.3) * 0.2;
        
        const scale = 1 + data.bass * 0.3;
        whaleRef.current.scale.set(scale, scale, scale);
        
        if (particlesRef.current) {
            const positions = particlesRef.current.geometry.attributes.position.array as Float32Array;
            for (let i = 0; i < particleCount; i++) {
                positions[i * 3 + 2] += 0.1;
                if (positions[i * 3 + 2] > 10) positions[i * 3 + 2] = -20;
            }
            particlesRef.current.geometry.attributes.position.needsUpdate = true;
        }
    });

    return (
        <group>
            <group ref={whaleRef}>
                <mesh position={[0, 0, 0]}>
                    <sphereGeometry args={[2, 16, 16]} />
                    <meshStandardMaterial color="#00ccff" emissive="#0088ff" />
                </mesh>
                <mesh position={[0, 0, -3]}>
                    <coneGeometry args={[1.5, 4, 16]} />
                    <meshStandardMaterial color="#ff00ff" emissive="#8800ff" />
                </mesh>
                <mesh position={[-2, 0, -1]} rotation={[0, 0, Math.PI / 4]}>
                    <boxGeometry args={[3, 0.3, 1]} />
                    <meshStandardMaterial color="#00ffff" emissive="#00ccff" />
                </mesh>
                <mesh position={[2, 0, -1]} rotation={[0, 0, -Math.PI / 4]}>
                    <boxGeometry args={[3, 0.3, 1]} />
                    <meshStandardMaterial color="#00ffff" emissive="#00ccff" />
                </mesh>
            </group>
            <points ref={particlesRef}>
                <bufferGeometry>
                    <bufferAttribute attach="attributes-position" count={particleCount} array={particlePositions} itemSize={3} />
                </bufferGeometry>
                <pointsMaterial size={0.15} color="#00ffff" transparent opacity={0.7} />
            </points>
        </group>
    );
};


// ==========================================
// MAIN SCENE COMPONENT
// ==========================================
export const Scene: React.FC<SceneProps> = ({ analyzer, isListening, visualizerType, colorSettings }) => {
  const [audioData, setAudioData] = useState({ bass: 0, mid: 0, high: 0, volume: 0 });
  
  useFrame(() => {
    if (analyzer.current) {
      const data = analyzer.current.getAudioData();
      setAudioData({ bass: data.bass, mid: data.mid, high: data.high, volume: data.volume });
    }
  });

  return (
    <>
      <ambientLight intensity={0.5 + audioData.volume * 0.5} />
      <pointLight position={[10, 10, 10]} intensity={1 + audioData.high * 2} color="#00ccff" />
      <pointLight position={[-10, -10, -10]} color="purple" intensity={0.5 + audioData.bass * 2} />
      <pointLight position={[0, 10, -10]} color="#ff0055" intensity={0.5 + audioData.mid * 2} />

      <group>
        {visualizerType === VisualizerType.WAVE && <VisualizerWave analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.SPECTRUM && <VisualizerSpectrum analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.SPHERE && <VisualizerSphere analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.TUNNEL && <VisualizerTunnel analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.HEXGRID && <VisualizerHexGrid analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.CRYSTALS && <VisualizerCrystals analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.HEARTBEAT && <VisualizerHeartbeat analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.COSMIC_TIDE && <VisualizerCosmicTide analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.HYPER_GRID && <VisualizerHyperGrid analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.CYBERSTORM && <VisualizerCyberstorm analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.FRACTAL_FOREST && <VisualizerFractalForest analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.PLASMA_SUN && <VisualizerPlasmaSun analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.QUANTUM_BLOOM && <VisualizerQuantumBloom analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.DUAL_SUNS && <VisualizerDualSuns analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.NEON_PHOENIX && <VisualizerNeonPhoenix analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.WORMHOLE && <VisualizerWormhole analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.SAKURA_STORM && <VisualizerSakuraStorm analyzer={analyzer} colorSettings={colorSettings} />}
        {visualizerType === VisualizerType.COSMIC_WHALE && <VisualizerCosmicWhale analyzer={analyzer} colorSettings={colorSettings} />}
      </group>

      <EffectComposer enableNormalPass={false}>
        <Bloom luminanceThreshold={0.2} mipmapBlur intensity={(1.5 + audioData.volume * 2) * colorSettings.glowIntensity} />
        <Noise opacity={0.05 + audioData.high * 0.05} />
        <Vignette eskil={false} offset={0.1} darkness={0.5 - audioData.volume * 0.2} />
        <ChromaticAberration offset={[0.002 + audioData.bass * 0.003, 0.002 + audioData.bass * 0.003]} />
      </EffectComposer>
    </>
  );
};