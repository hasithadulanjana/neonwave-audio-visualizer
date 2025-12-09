import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Scene } from './components/Scene';
import { YouTubePlayer } from './components/YouTubePlayer';
import { AudioAnalyzer, RemoteAudioAnalyzer, IAudioAnalyzer, extractVideoID } from './services/audioService';
import { AppState, VisualizerType, ColorSettings } from './types';

type InputMode = 'YOUTUBE' | 'LOCAL';

// Channel for syncing state between Parent and Child windows
const BROADCAST_CHANNEL_NAME = 'neonwave_sync';

function App() {
  // --- CHILD WINDOW LOGIC ---
  const [isChildWindow, setIsChildWindow] = useState(false);
  const [childVisualizerType, setChildVisualizerType] = useState<VisualizerType>(VisualizerType.WAVE);
  const [childColorSettings, setChildColorSettings] = useState<ColorSettings>({
    hue: 0.5,
    saturation: 0.9,
    brightness: 0.6,
    colorSpeed: 0.15,
    effectScale: 1,
    glowIntensity: 1.5
  });
  
  // Use layout effect to check URL params immediately before paint
  useLayoutEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'child') {
      setIsChildWindow(true);
      // Get initial visualizer type from parent via URL
      const vizType = params.get('visualizer');
      if (vizType && vizType in VisualizerType) {
        setChildVisualizerType(vizType as VisualizerType);
      }
    }
  }, []);
  
  // --- PARENT WINDOW STATE ---
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [inputMode, setInputMode] = useState<InputMode>('YOUTUBE');
  const [visualizerType, setVisualizerType] = useState<VisualizerType>(VisualizerType.WAVE);
  const [showControls, setShowControls] = useState(false);
  const [colorSettings, setColorSettings] = useState<ColorSettings>({
    hue: 0.5,
    saturation: 0.9,
    brightness: 0.6,
    colorSpeed: 0.15,
    effectScale: 1,
    glowIntensity: 1.5
  });
  
  // YouTube State
  const [urlInput, setUrlInput] = useState('https://www.youtube.com/watch?v=5wTqD-d1q5I');
  const [currentVideoId, setCurrentVideoId] = useState<string | null>(null);
  const [audioOnlyMode, setAudioOnlyMode] = useState(false);
  const [showPlayer, setShowPlayer] = useState(true);

  // Local File State
  const [localFileUrl, setLocalFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const audioRef = useRef<HTMLAudioElement>(null);
  
  // Refs
  const analyzerRef = useRef<IAudioAnalyzer | null>(null);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  // --- INITIALIZATION ---
  useEffect(() => {
    if (isChildWindow) {
      // Child Mode: Use Remote Analyzer
      analyzerRef.current = new RemoteAudioAnalyzer();
      
      const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data.type === 'AUDIO_DATA') {
           (analyzerRef.current as RemoteAudioAnalyzer).updateData(event.data.payload);
        } else if (event.data.type === 'SET_VISUALIZER') {
           setChildVisualizerType(event.data.payload);
        } else if (event.data.type === 'SET_COLORS') {
           setChildColorSettings(event.data.payload);
        }
      };
      broadcastChannelRef.current = channel;

    } else {
      // Parent Mode: Use Real Analyzer
      analyzerRef.current = new AudioAnalyzer();
      broadcastChannelRef.current = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    }

    return () => {
      analyzerRef.current?.stopListening();
      broadcastChannelRef.current?.close();
    };
  }, [isChildWindow]);

  // --- PARENT: SYNC LOOP ---
  // If we are the parent, we need to continuously broadcast audio data to the child
  useEffect(() => {
    if (isChildWindow) return; // Child doesn't broadcast

    let animationFrameId: number;

    const broadcastLoop = () => {
      if (analyzerRef.current && broadcastChannelRef.current) {
        // We only broadcast if we are actually listening/playing
        const data = analyzerRef.current.getAudioData();
        // Sending typed arrays is efficient with structured clone algorithm
        broadcastChannelRef.current.postMessage({
           type: 'AUDIO_DATA',
           payload: data
        });
      }
      animationFrameId = requestAnimationFrame(broadcastLoop);
    };
    
    broadcastLoop();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isChildWindow]);

  // --- PARENT: SYNC VISUALIZER CHANGE ---
  useEffect(() => {
     if (!isChildWindow && broadcastChannelRef.current) {
         broadcastChannelRef.current.postMessage({
             type: 'SET_VISUALIZER',
             payload: visualizerType
         });
     }
  }, [visualizerType, isChildWindow]);

  // --- PARENT: SYNC COLOR SETTINGS ---
  useEffect(() => {
     if (!isChildWindow && broadcastChannelRef.current) {
         broadcastChannelRef.current.postMessage({
             type: 'SET_COLORS',
             payload: colorSettings
         });
     }
  }, [colorSettings, isChildWindow]);


  // --- EVENT HANDLERS (Parent Only) ---
  const handleYouTubeStart = async () => {
    const videoId = extractVideoID(urlInput);
    if (!videoId) {
      alert("Invalid YouTube URL");
      return;
    }

    if (audioRef.current) {
        audioRef.current.pause();
        setLocalFileUrl(null);
    }

    setCurrentVideoId(videoId);
    
    try {
      await analyzerRef.current?.startListening();
      setAppState(AppState.LISTENING);
    } catch (e) {
      console.error("Audio permission denied or error", e);
      alert("Audio access needed. Please:\n1. Click 'Share your screen'\n2. Select 'Chrome Tab' or 'Entire Screen'\n3. Check 'Share audio' checkbox\n4. Click Share");
      setAppState(AppState.ERROR); 
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setLocalFileUrl(url);
      setFileName(file.name);
      setCurrentVideoId(null);
      setAppState(AppState.IDLE);
    }
  };

  const handleLocalPlay = async () => {
      if (audioRef.current && analyzerRef.current) {
          try {
              await analyzerRef.current.connectAudioElement(audioRef.current);
              audioRef.current.play();
              setAppState(AppState.LISTENING);
          } catch (e) {
              console.error(e);
          }
      }
  };

  const openPopout = () => {
      const width = 800;
      const height = 600;
      const left = (window.screen.width - width) / 2;
      const top = (window.screen.height - height) / 2;
      
      window.open(
          window.location.href + (window.location.href.includes('?') ? '&' : '?') + `mode=child&visualizer=${visualizerType}`,
          'NeonWaveVisualizer',
          `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no`
      );
  };

  // --- RENDER: CHILD WINDOW (Visualizer Only) ---
  if (isChildWindow) {
    return (
      <div className="w-full h-full bg-black overflow-hidden">
        <Canvas camera={{ position: [0, 5, 10], fov: 45 }} gl={{ antialias: false }}>
          <Scene 
             analyzer={analyzerRef} 
             isListening={true} 
             visualizerType={childVisualizerType}
             colorSettings={childColorSettings}
          />
        </Canvas>
      </div>
    );
  }

  // --- RENDER: PARENT WINDOW (Controls + Preview) ---
  const effects = [
    { type: VisualizerType.WAVE, icon: 'fa-water', label: 'Wave' },
    { type: VisualizerType.SPECTRUM, icon: 'fa-circle-notch', label: 'Spectrum' },
    { type: VisualizerType.SPHERE, icon: 'fa-globe', label: 'Sphere' },
    { type: VisualizerType.TUNNEL, icon: 'fa-bullseye', label: 'Tunnel' },
    { type: VisualizerType.HEXGRID, icon: 'fa-th', label: 'Hex' },
    { type: VisualizerType.CRYSTALS, icon: 'fa-gem', label: 'Crystals' },
    { type: VisualizerType.HEARTBEAT, icon: 'fa-heart', label: 'Heart' },
    { type: VisualizerType.COSMIC_TIDE, icon: 'fa-wave-square', label: 'Tide' },
    { type: VisualizerType.HYPER_GRID, icon: 'fa-border-all', label: 'Grid' },
    { type: VisualizerType.CYBERSTORM, icon: 'fa-tornado', label: 'Storm' },
    { type: VisualizerType.FRACTAL_FOREST, icon: 'fa-tree', label: 'Forest' },
    { type: VisualizerType.PLASMA_SUN, icon: 'fa-sun', label: 'Plasma' },
    { type: VisualizerType.QUANTUM_BLOOM, icon: 'fa-flower', label: 'Bloom' },
    { type: VisualizerType.DUAL_SUNS, icon: 'fa-yin-yang', label: 'Dual' },
    { type: VisualizerType.NEON_PHOENIX, icon: 'fa-dove', label: 'Phoenix' },
    { type: VisualizerType.WORMHOLE, icon: 'fa-circle', label: 'Wormhole' },
    { type: VisualizerType.SAKURA_STORM, icon: 'fa-leaf', label: 'Sakura' },
    { type: VisualizerType.COSMIC_WHALE, icon: 'fa-fish', label: 'Whale' },
  ];

  return (
    <div className="relative w-full h-full bg-black text-white font-sans overflow-hidden">
      
      {/* 3D Background Canvas (Preview) */}
      <div className="absolute inset-0 z-0 opacity-50">
        <Canvas camera={{ position: [0, 5, 10], fov: 45 }} gl={{ antialias: false }}>
          <Scene analyzer={analyzerRef} isListening={appState === AppState.LISTENING} visualizerType={visualizerType} colorSettings={colorSettings} />
        </Canvas>
      </div>

      {/* UI Overlay */}
      <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-8">
        
        {/* Header */}
        <header className="pointer-events-auto flex flex-col md:flex-row justify-between items-center gap-4 bg-black/60 backdrop-blur-md p-4 rounded-xl border border-white/10">
          <div className="flex items-center gap-3">
            <div className={`w-3 h-3 rounded-full ${appState === AppState.LISTENING ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
            <h1 className="text-xl font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-500 uppercase">
              NeonWave
            </h1>
          </div>
          
          <div className="flex gap-4 items-center">
             <button 
                onClick={() => setShowControls(!showControls)}
                className="bg-white/10 hover:bg-white/20 text-purple-400 border border-purple-500/30 px-3 py-1 rounded-lg text-sm transition-all"
             >
                 <i className="fas fa-sliders-h mr-2"></i>Controls
             </button>
             
             <button 
                onClick={openPopout}
                className="bg-white/10 hover:bg-white/20 text-cyan-400 border border-cyan-500/30 px-3 py-1 rounded-lg text-sm transition-all"
             >
                 <i className="fas fa-external-link-alt mr-2"></i>Popout
             </button>

             {/* Mode Switcher */}
             <div className="flex bg-black/50 rounded-lg p-1 border border-white/10">
                <button 
                  onClick={() => setInputMode('YOUTUBE')}
                  className={`px-3 py-1 text-sm rounded-md transition-all ${inputMode === 'YOUTUBE' ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white'}`}
                >
                  <i className="fab fa-youtube mr-2"></i>YouTube
                </button>
                <button 
                  onClick={() => setInputMode('LOCAL')}
                  className={`px-3 py-1 text-sm rounded-md transition-all ${inputMode === 'LOCAL' ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white'}`}
                >
                  <i className="fas fa-file-audio mr-2"></i>Local File
                </button>
             </div>
          </div>
        </header>

        {/* Center Control Panel */}
        <div className={`pointer-events-auto transition-all duration-500 flex flex-col items-center justify-center gap-6 ${appState === AppState.LISTENING ? 'opacity-100' : 'opacity-100'}`}>
          
          <div className="w-full max-w-md bg-black/80 backdrop-blur-xl p-6 rounded-2xl border border-white/10 shadow-2xl transform transition hover:scale-[1.02]">
            
            {inputMode === 'YOUTUBE' ? (
              <>
                <label className="block text-sm font-medium text-gray-400 mb-2">YouTube URL</label>
                <div className="flex gap-2 mb-4">
                  <input 
                    type="text" 
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Paste YouTube Link..."
                    className="flex-1 bg-white/5 border border-white/10 rounded-lg px-4 py-2 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <button 
                    onClick={handleYouTubeStart}
                    className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white px-6 py-2 rounded-lg font-bold shadow-lg transition-all active:scale-95"
                  >
                    PLAY
                  </button>
                </div>
                
                <div className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer hover:text-white transition-colors" onClick={() => setAudioOnlyMode(!audioOnlyMode)}>
                   <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${audioOnlyMode ? 'bg-purple-500 border-purple-500' : 'border-gray-500'}`}>
                      {audioOnlyMode && <i className="fas fa-check text-[10px] text-white"></i>}
                   </div>
                   <span>Hide Video (Audio Only)</span>
                </div>
                
                <p className="text-xs text-gray-500 mt-4 text-center">
                  <i className="fas fa-microphone mr-1"></i> 
                  Click PLAY, then select "Share audio" in the screen share dialog to capture YouTube audio directly.
                </p>
              </>
            ) : (
              <>
                <label className="block text-sm font-medium text-gray-400 mb-2">Local Audio File</label>
                <div className="flex flex-col gap-4">
                  <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-white/10 border-dashed rounded-lg cursor-pointer bg-white/5 hover:bg-white/10 transition-colors group">
                      <div className="flex flex-col items-center justify-center pt-5 pb-6">
                          <i className="fas fa-cloud-upload-alt text-3xl text-gray-400 group-hover:text-purple-400 transition-colors mb-2"></i>
                          <p className="text-sm text-gray-400"><span className="font-semibold">Click to upload</span> audio file</p>
                          <p className="text-xs text-gray-500">MP3, WAV, OGG</p>
                      </div>
                      <input type="file" className="hidden" accept="audio/*" onChange={handleFileChange} />
                  </label>

                  {localFileUrl && (
                    <div className="bg-white/10 rounded-lg p-3 border border-white/5">
                        <div className="text-sm text-cyan-400 mb-2 truncate"><i className="fas fa-music mr-2"></i>{fileName}</div>
                        <audio 
                            ref={audioRef} 
                            controls 
                            src={localFileUrl} 
                            onPlay={handleLocalPlay}
                            className="w-full h-8"
                            style={{ filter: 'invert(1) hue-rotate(180deg)' }} 
                        />
                    </div>
                  )}
                  
                  <p className="text-xs text-gray-500 text-center">
                    <i className="fas fa-bolt mr-1"></i> 
                    Direct audio analysis (No microphone needed).
                  </p>
                </div>
              </>
            )}

          </div>
        </div>

        {/* Footer Controls - Visualizer Switcher */}
        <div className="pointer-events-auto flex justify-center pb-4 gap-4">
            {/* Color Controls Panel */}
            {showControls && (
              <div className="p-4 bg-black/80 backdrop-blur-md rounded-2xl border border-white/10 shadow-2xl max-w-xs">
                <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                  <i className="fas fa-palette"></i>Color Settings
                </h3>
                
                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Hue Shift</label>
                    <input 
                      type="range" 
                      min="0" 
                      max="1" 
                      step="0.01" 
                      value={colorSettings.hue}
                      onChange={(e) => setColorSettings({...colorSettings, hue: parseFloat(e.target.value)})}
                      className="w-full"
                    />
                  </div>
                  
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Saturation</label>
                    <input 
                      type="range" 
                      min="0" 
                      max="1" 
                      step="0.01" 
                      value={colorSettings.saturation}
                      onChange={(e) => setColorSettings({...colorSettings, saturation: parseFloat(e.target.value)})}
                      className="w-full"
                    />
                  </div>
                  
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Brightness</label>
                    <input 
                      type="range" 
                      min="0" 
                      max="1" 
                      step="0.01" 
                      value={colorSettings.brightness}
                      onChange={(e) => setColorSettings({...colorSettings, brightness: parseFloat(e.target.value)})}
                      className="w-full"
                    />
                  </div>
                  
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Color Speed</label>
                    <input 
                      type="range" 
                      min="0" 
                      max="0.5" 
                      step="0.01" 
                      value={colorSettings.colorSpeed}
                      onChange={(e) => setColorSettings({...colorSettings, colorSpeed: parseFloat(e.target.value)})}
                      className="w-full"
                    />
                  </div>
                  
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Effect Scale</label>
                    <input 
                      type="range" 
                      min="0.3" 
                      max="2" 
                      step="0.1" 
                      value={colorSettings.effectScale}
                      onChange={(e) => setColorSettings({...colorSettings, effectScale: parseFloat(e.target.value)})}
                      className="w-full"
                    />
                  </div>
                  
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Glow Intensity</label>
                    <input 
                      type="range" 
                      min="0" 
                      max="5" 
                      step="0.1" 
                      value={colorSettings.glowIntensity}
                      onChange={(e) => setColorSettings({...colorSettings, glowIntensity: parseFloat(e.target.value)})}
                      className="w-full"
                    />
                  </div>
                  
                  <button 
                    onClick={() => setColorSettings({ hue: 0.5, saturation: 0.9, brightness: 0.6, colorSpeed: 0.15, effectScale: 1, glowIntensity: 1.5 })}
                    className="w-full bg-white/10 hover:bg-white/20 text-white px-3 py-1 rounded text-xs transition-all"
                  >
                    Reset
                  </button>
                </div>
              </div>
            )}
            
            <div className="flex gap-2 p-2 bg-black/60 backdrop-blur-md rounded-2xl border border-white/10 overflow-x-auto max-w-full shadow-2xl">
                {effects.map((effect) => (
                    <button
                        key={effect.type}
                        onClick={() => setVisualizerType(effect.type)}
                        className={`flex flex-col items-center justify-center w-16 h-14 rounded-xl transition-all duration-300 ${
                            visualizerType === effect.type 
                            ? 'bg-white/20 text-cyan-400 scale-105 shadow-[0_0_15px_rgba(34,211,238,0.3)]' 
                            : 'text-gray-500 hover:text-white hover:bg-white/10'
                        }`}
                    >
                        <i className={`fas ${effect.icon} text-lg mb-1`}></i>
                        <span className="text-[10px] font-medium tracking-wide uppercase">{effect.label}</span>
                    </button>
                ))}
            </div>
        </div>

        {/* YouTube Player Floating Window */}
        <div 
          className={`pointer-events-auto absolute bottom-24 right-8 w-80 md:w-96 aspect-video transition-all duration-500 origin-bottom-right rounded-lg overflow-hidden border border-white/20 shadow-2xl
          ${(showPlayer && currentVideoId && inputMode === 'YOUTUBE') ? 'scale-100 translate-y-0 opacity-100' : 'scale-0 translate-y-20 opacity-0'}
          ${audioOnlyMode ? '!w-0 !h-0 !opacity-0' : ''}
          `}
        >
           {currentVideoId && inputMode === 'YOUTUBE' && (
             <YouTubePlayer 
                videoId={currentVideoId} 
                onReady={() => console.log("Player Ready")} 
             />
           )}
        </div>
        
        {/* Audio Only Indicator */}
        {inputMode === 'YOUTUBE' && currentVideoId && audioOnlyMode && (
             <div className="pointer-events-auto absolute bottom-24 right-8 bg-black/80 backdrop-blur border border-white/20 p-4 rounded-xl flex items-center gap-4 animate-pulse shadow-lg">
                 <i className="fab fa-youtube text-red-500 text-2xl"></i>
                 <div>
                     <div className="text-sm font-bold text-white">Playing Audio</div>
                     <div className="text-xs text-gray-400">Video Hidden</div>
                 </div>
                 <button onClick={() => setAudioOnlyMode(false)} className="ml-2 text-gray-400 hover:text-white transition-colors">
                     <i className="fas fa-eye"></i>
                 </button>
             </div>
        )}

      </div>
    </div>
  );
}

export default App;