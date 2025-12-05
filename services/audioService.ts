import { AudioData } from '../types';

export interface IAudioAnalyzer {
  startListening(): Promise<void>;
  stopListening(): void;
  getAudioData(): AudioData;
  connectAudioElement(element: HTMLAudioElement): Promise<void>;
}

export class AudioAnalyzer implements IAudioAnalyzer {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | MediaElementAudioSourceNode | null = null;
  private stream: MediaStream | null = null;
  private dataArray: Uint8Array = new Uint8Array(0);
  private timeArray: Uint8Array = new Uint8Array(0);

  constructor(fftSize: number = 512) {
    // Context is initialized lazily
  }

  private initContext() {
    if (!this.context) {
      this.context = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (!this.analyser) {
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.75;
      
      const bufferLength = this.analyser.frequencyBinCount;
      this.dataArray = new Uint8Array(bufferLength);
      this.timeArray = new Uint8Array(bufferLength);
    }
  }

  async startListening(): Promise<void> {
    try {
      this.initContext();
      if (this.context?.state === 'suspended') {
        await this.context.resume();
      }

      this.disconnectSource();

      // Try to capture system audio first (Chrome/Edge with getDisplayMedia)
      try {
        const displayStream = await (navigator.mediaDevices as any).getDisplayMedia({
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            systemAudio: 'include'
          }
        });
        
        const audioTracks = displayStream.getAudioTracks();
        if (audioTracks.length > 0) {
          this.stream = new MediaStream(audioTracks);
          displayStream.getVideoTracks().forEach(track => track.stop());
        } else {
          throw new Error('No audio track in display stream');
        }
      } catch (displayError) {
        console.log('System audio capture failed, falling back to microphone');
        this.stream = await navigator.mediaDevices.getUserMedia({ 
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          }
        });
      }
      
      if (this.context && this.analyser) {
        this.source = this.context.createMediaStreamSource(this.stream);
        this.source.connect(this.analyser);
      }
      
    } catch (error) {
      console.error("Error accessing audio:", error);
      throw error;
    }
  }

  async connectAudioElement(element: HTMLAudioElement): Promise<void> {
    try {
      this.initContext();
      if (this.context?.state === 'suspended') {
        await this.context.resume();
      }

      this.disconnectSource();

      if (this.context && this.analyser) {
        this.source = this.context.createMediaElementSource(element);
        this.source.connect(this.analyser);
        this.analyser.connect(this.context.destination); // Connect to speakers
      }
    } catch (error) {
      console.error("Error connecting audio element:", error);
    }
  }

  disconnectSource() {
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    // If we had a microphone stream, stop the tracks
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

  stopListening() {
    this.disconnectSource();
    if (this.context) {
      this.context.close();
      this.context = null;
      this.analyser = null;
    }
  }

  getAudioData(): AudioData {
    if (!this.analyser) {
      return {
        frequency: new Uint8Array(0),
        timeDomain: new Uint8Array(0),
        bass: 0,
        mid: 0,
        high: 0,
        volume: 0
      };
    }

    this.analyser.getByteFrequencyData(this.dataArray);
    this.analyser.getByteTimeDomainData(this.timeArray);

    const length = this.dataArray.length;
    
    // Better frequency band separation (FFT 2048 -> 1024 bins)
    // Bass: 20-250 Hz (bins 0-25)
    // Mid: 250-2000 Hz (bins 25-200)  
    // High: 2000-20000 Hz (bins 200-1024)
    const bassRange = this.dataArray.slice(0, 25); 
    const midRange = this.dataArray.slice(25, 200);
    const highRange = this.dataArray.slice(200, Math.min(length, 512));

    const getAvg = (arr: Uint8Array) => {
      let sum = 0;
      for (let i = 0; i < arr.length; i++) {
        sum += arr[i];
      }
      return sum / (arr.length || 1);
    };

    const bass = Math.pow(getAvg(bassRange) / 255, 0.8);
    const mid = Math.pow(getAvg(midRange) / 255, 0.8);
    const high = Math.pow(getAvg(highRange) / 255, 0.8);

    let sum = 0;
    for(let i = 0; i < length; i++) {
        sum += this.dataArray[i];
    }
    const volume = Math.pow(sum / length / 255, 0.8);

    return {
      frequency: this.dataArray,
      timeDomain: this.timeArray,
      bass,
      mid,
      high,
      volume
    };
  }
}

/**
 * RemoteAudioAnalyzer
 * Used by the child window to serve data received via BroadcastChannel
 */
export class RemoteAudioAnalyzer implements IAudioAnalyzer {
  private currentData: AudioData = {
    frequency: new Uint8Array(0),
    timeDomain: new Uint8Array(0),
    bass: 0,
    mid: 0,
    high: 0,
    volume: 0
  };

  async startListening(): Promise<void> {
    // No-op in remote
  }

  stopListening(): void {
    // No-op in remote
  }

  async connectAudioElement(element: HTMLAudioElement): Promise<void> {
    // No-op in remote
  }

  // Called by the React component when new data arrives from the channel
  updateData(data: AudioData) {
    this.currentData = data;
  }

  getAudioData(): AudioData {
    return this.currentData;
  }
}

export const extractVideoID = (url: string): string | null => {
    const regExp = /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/;
    const match = url.match(regExp);
    return (match && match[7].length === 11) ? match[7] : null;
};