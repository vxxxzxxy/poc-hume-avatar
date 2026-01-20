import { useEffect, useRef, forwardRef, useImperativeHandle, useState } from 'react';
import { SimliClient, type SimliClientConfig } from 'simli-client';

interface SimliAvatarProps {
  apiKey?: string;
  avatarId?: string;
  className?: string;
  enabled?: boolean;
  playAudio?: boolean;
}

export interface SimliAvatarRef {
  sendAudioData: (audioData: ArrayBuffer | Float32Array) => void;
}

const SIMLI_SAMPLE_RATE = 16000;
const HUME_SAMPLE_RATE = 48000;

const downsampleFloat32 = (input: Float32Array, inputRate: number, outputRate: number) => {
  if (outputRate === inputRate) {
    return input;
  }
  const ratio = inputRate / outputRate;
  const newLength = Math.round(input.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
      accum += input[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return result;
};

const float32ToPcm16 = (input: Float32Array) => {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Uint8Array(buffer);
};

const applyEdgeFade = (input: Float32Array, fadeSamples: number) => {
  const length = input.length;
  if (length === 0 || fadeSamples <= 0) return input;
  const fade = Math.min(fadeSamples, Math.floor(length / 2));
  if (fade === 0) return input;
  for (let i = 0; i < fade; i++) {
    const gain = i / fade;
    input[i] *= gain;
    input[length - 1 - i] *= gain;
  }
  return input;
};

export const SimliAvatar = forwardRef<SimliAvatarRef, SimliAvatarProps>(({
  apiKey,
  avatarId,
  className = "",
  enabled = true,
  playAudio = true,
}, ref) => {
  const simliClientRef = useRef<SimliClient | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [mediaReady, setMediaReady] = useState(false);
  const lastAudioTsRef = useRef<number>(0);
  const keepAliveTimerRef = useRef<number | null>(null);
  const initInFlightRef = useRef(false);
  const initKeyRef = useRef<string | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);

  useImperativeHandle(ref, () => ({
    sendAudioData: (audioData: ArrayBuffer | Float32Array) => {
      const simliClient = simliClientRef.current;
      if (!enabled || !simliClient || !simliClient.isConnected()) return;

      let float32: Float32Array;
      if (audioData instanceof Float32Array) {
        float32 = audioData;
      } else {
        const int16 = new Int16Array(audioData);
        float32 = new Float32Array(int16.length);
        for (let i = 0; i < int16.length; i++) {
          float32[i] = int16[i] / 32768.0;
        }
      }

      const downsampled = downsampleFloat32(float32, HUME_SAMPLE_RATE, SIMLI_SAMPLE_RATE);
      const faded = applyEdgeFade(downsampled, 64);
      const pcm16 = float32ToPcm16(faded);
      lastAudioTsRef.current = Date.now();
      simliClient.sendAudioData(pcm16);
    }
  }));

  useEffect(() => {
    if (!enabled) {
      if (simliClientRef.current) {
        simliClientRef.current.close();
        simliClientRef.current = null;
      }
      if (keepAliveTimerRef.current) {
        window.clearInterval(keepAliveTimerRef.current);
        keepAliveTimerRef.current = null;
      }
      setIsInitialized(false);
      return;
    }
    if (!apiKey || !avatarId) {
      console.warn('SimliAvatar: apiKey and avatarId are required');
      setIsInitialized(false);
      return;
    }
    if (!mediaReady || !videoRef.current || !audioRef.current) {
      return;
    }

    const initializeSimli = async () => {
      try {
        const initKey = `${apiKey}|${avatarId}`;
        if (initInFlightRef.current || initKeyRef.current === initKey) {
          return;
        }
        initInFlightRef.current = true;
        initKeyRef.current = initKey;

        const simliClient = new SimliClient();
        simliClientRef.current = simliClient;

        const config: SimliClientConfig = {
          apiKey,
          faceID: avatarId,
          handleSilence: true,
          maxSessionLength: 600,
          maxIdleTime: 300,
          session_token: "",
          videoRef: videoRef.current!,
          audioRef: audioRef.current!,
          enableConsoleLogs: true,
          SimliURL: "",
          maxRetryAttempts: 100,
          retryDelay_ms: 2000,
          videoReceivedTimeout: 15000,
          enableSFU: true,
          model: "fasttalk",
        };

        simliClient.Initialize(config);

        const onConnected = () => {
          setIsInitialized(true);
          if (videoRef.current) {
            videoRef.current.muted = true;
            videoRef.current.play().catch(() => {});
          }
          if (audioRef.current) {
            audioRef.current.muted = !playAudio;
            audioRef.current.volume = playAudio ? 1 : 0;
            audioRef.current.play().catch(() => {});
          }
          console.log('Simli avatar initialized successfully');
        };
        const onDisconnected = () => {
          setIsInitialized(false);
        };
        const onFailed = (reason: string) => {
          console.error('Error initializing Simli avatar:', reason);
          setIsInitialized(false);
          initKeyRef.current = null;
        };

        simliClient.on('connected', onConnected);
        simliClient.on('disconnected', onDisconnected);
        simliClient.on('failed', onFailed);

        await simliClient.start();

        if (keepAliveTimerRef.current) {
          window.clearInterval(keepAliveTimerRef.current);
        }
        keepAliveTimerRef.current = window.setInterval(() => {
          const client = simliClientRef.current;
          if (!client || !client.isConnected()) return;
          const lastAudioTs = lastAudioTsRef.current;
          if (Date.now() - lastAudioTs < 1500) return;
          // Enviar silencio para evitar cierre por idle
          const silentSamples = new Float32Array(320); // ~20ms a 16kHz
          client.sendAudioData(float32ToPcm16(silentSamples));
        }, 1000);
      } catch (error) {
        console.error('Error initializing Simli avatar:', error);
        setIsInitialized(false);
        initKeyRef.current = null;
      } finally {
        initInFlightRef.current = false;
      }
    };

    initializeSimli();

    return () => {
      if (simliClientRef.current) {
        simliClientRef.current.close();
        simliClientRef.current = null;
      }
      if (keepAliveTimerRef.current) {
        window.clearInterval(keepAliveTimerRef.current);
        keepAliveTimerRef.current = null;
      }
      setIsInitialized(false);
    };
  }, [apiKey, avatarId, mediaReady, enabled, playAudio]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.muted = !playAudio;
    audioRef.current.volume = playAudio ? 1 : 0;
    if (playAudio) {
      audioRef.current.play().catch(() => {});
    }
  }, [playAudio]);

  useEffect(() => {
    if (!enabled || !playAudio) return;
    const ensureAudioPlays = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.muted) {
        audio.muted = false;
      }
      if (audio.volume === 0) {
        audio.volume = 1;
      }
      if (audio.paused) {
        audio.play().catch(() => {});
      }
    };

    ensureAudioPlays();
    const intervalId = window.setInterval(ensureAudioPlays, 2000);
    return () => window.clearInterval(intervalId);
  }, [enabled, playAudio]);

  return (
    <div className={`simli-avatar-container ${className} flex items-center justify-center`}>
      <div className="w-[512px] h-[512px] max-w-full max-h-full mx-auto flex items-center justify-center">
        <div className="relative w-full h-full bg-gray-900">
          <video
            ref={(el) => {
              videoRef.current = el;
              setMediaReady(Boolean(el && audioRef.current));
            }}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          <audio
            ref={(el) => {
              audioRef.current = el;
              setMediaReady(Boolean(el && videoRef.current));
            }}
            autoPlay
            muted={!playAudio}
          />
          {!isInitialized && (
            <div className="absolute inset-0 flex items-center justify-center text-white">
              <div className="text-center">
                <p className="text-lg font-semibold mb-2">Simli Avatar</p>
                <p className="text-sm opacity-75">
                  {!apiKey || !avatarId ? 'Configure API Key and Avatar ID' : 'Initializing...'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

SimliAvatar.displayName = 'SimliAvatar';