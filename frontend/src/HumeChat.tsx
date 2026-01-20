import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useVoice, VoiceProvider } from '@humeai/voice-react';
import { Mic, MicOff } from 'lucide-react';
import { SimliAvatar } from './SimliAvatar';
import type { SimliAvatarRef } from './SimliAvatar';

// Utilidad para convertir base64 a ArrayBuffer
const base64ToArrayBuffer = (base64: string) => {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};

// Utilidad para convertir ArrayBuffer a Float32Array
const arrayBufferToFloat32Array = (buffer: ArrayBuffer) => {
  const int16Array = new Int16Array(buffer);
  const float32Array = new Float32Array(int16Array.length);
  for (let i = 0; i < int16Array.length; i++) {
    float32Array[i] = int16Array[i] / 32768.0;
  }
  return float32Array;
};

const ChatContent = ({ 
  accessToken, 
  onAudioReceivedRef 
}: { 
  accessToken: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onAudioReceivedRef: React.MutableRefObject<((msg: any) => void) | null>;
}) => {
  const { 
    connect, 
    disconnect, 
    status, 
    messages, 
    lastVoiceMessage, 
    micFft,
    isMuted,
    unmute,
    mute,
    muteAudio
  } = useVoice();

  // Silenciar el audio del SDK para usar nuestro propio ruteo
  useEffect(() => {
    if (status.value === 'connected') {
      muteAudio();
    }
  }, [status.value, muteAudio]);

  const simliAvatarRef = useRef<SimliAvatarRef>(null);
  const [isAvatarEnabled, setIsAvatarEnabled] = useState(true);
  const useSimliAudioOutput = true;
  const audioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const LOOKAHEAD_TIME = 0.1; // 100ms de margen para evitar gaps

  // Inicializar AudioContext para Simli
  useEffect(() => {
    const initAudioContext = async () => {
      try {
        if (!audioContextRef.current) {
          const AudioContextConstructor =
            window.AudioContext ??
            (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AudioContextConstructor) {
            throw new Error('AudioContext no disponible en este navegador.');
          }
          audioContextRef.current = new AudioContextConstructor({
            latencyHint: 'interactive',
            sampleRate: 48000
          });

          // Resume context if suspended (required by browsers)
          if (audioContextRef.current.state === 'suspended') {
            await audioContextRef.current.resume();
          }
        }
        console.log("AudioContext inicializado para Simli");
      } catch (err) {
        console.error("Error inicializando AudioContext:", err);
      }
    };

    initAudioContext();
  }, []);

  // Manejador de audio de Hume (Audio Manual)
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onAudioReceivedRef.current = async (msg: any) => {
      const ctx = audioContextRef.current;

      if (!ctx || !msg.data) return;

      try {
        const arrayBuffer = base64ToArrayBuffer(msg.data);
        const bufferToUse = arrayBuffer.byteLength % 2 === 0
          ? arrayBuffer
          : arrayBuffer.slice(0, arrayBuffer.byteLength - 1);

        // Convertir a Float32Array para Simli
        const float32Array = arrayBufferToFloat32Array(bufferToUse);

        // Enviar audio a Simli para lip-sync
        if (simliAvatarRef.current) {
          simliAvatarRef.current.sendAudioData(float32Array);
        }

        if (!useSimliAudioOutput) {
          // También reproducir el audio normalmente
          const audioBuffer = ctx.createBuffer(1, float32Array.length, 48000);
          audioBuffer.copyToChannel(float32Array, 0);

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;

          // GainNode para suavizar transiciones y evitar "pops"
          const gainNode = ctx.createGain();
          const fadeTime = 0.005; // 5ms de fade

          source.connect(gainNode);
          gainNode.connect(ctx.destination);

          // Sincronizacion mas precisa
          const currentTime = ctx.currentTime;
          let startTime = nextStartTimeRef.current;

          if (startTime < currentTime) {
            // Si estamos atrasados o es el primer chunk, añadimos el lookahead
            startTime = currentTime + LOOKAHEAD_TIME;
          }

          // Aplicar pequeños fades al inicio y final del buffer
          gainNode.gain.setValueAtTime(0, startTime);
          gainNode.gain.linearRampToValueAtTime(1, startTime + fadeTime);
          gainNode.gain.setValueAtTime(1, startTime + audioBuffer.duration - fadeTime);
          gainNode.gain.linearRampToValueAtTime(0, startTime + audioBuffer.duration);

          source.start(startTime);
          nextStartTimeRef.current = startTime + audioBuffer.duration;
        }

      } catch (err) {
        console.error("Error procesando audio de Hume:", err);
      }
    };

    return () => {
      onAudioReceivedRef.current = null;
    };
  }, [onAudioReceivedRef, useSimliAudioOutput]);

  // Simli maneja su propia animación internamente, no necesitamos loop adicional

  const emotions = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const msg = lastVoiceMessage as any;
    if (msg?.type === 'user_message' || msg?.type === 'assistant_message') {
      const expressionData = msg.models?.prosody?.scores;
      if (expressionData) {
        return Object.entries(expressionData)
          .sort(([, a], [, b]) => (b as number) - (a as number))
          .slice(0, 5) as [string, number][];
      }
    }
    return null;
  }, [lastVoiceMessage]);

  useEffect(() => {
    if (messages.length > 0) {
      console.log('Mensajes actuales:', messages);
    }
  }, [messages]);

  const handleToggleConnection = useCallback(async () => {
    // Asegurar que el AudioContext este activo (requiere gesto de usuario)
    if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    if (status.value === 'connected') {
      disconnect();
    } else {
      console.log('--- Intentando conectar a Hume ---');
      try {
        // FORZAR SOLICITUD DE MICRÓFONO
        console.log('Solicitando permiso de micrófono al navegador...');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        console.log('Permiso concedido. Deteniendo stream temporal para que el SDK tome el control.');
        stream.getTracks().forEach(track => track.stop());

        console.log('Llamando a connect() del SDK...');
        await connect({
          auth: { type: 'accessToken', value: accessToken },
          configId: import.meta.env.HUME_EVI_CONFIG_ID, 
        });
        console.log('Llamada a connect() completada');
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        console.error('--- ERROR EN CONEXIÓN ---');
        console.error('Mensaje:', errorMessage);
        alert(`Error: ${errorMessage}`);
      }
    }
  }, [status.value, connect, disconnect, accessToken]);

  // Visualizador de ondas (FFT)
  const renderWaves = () => {
    if (status.value !== 'connected') return null;
    
    // Tomamos una muestra de las frecuencias para las ondas
    const waves = micFft ? Array.from(micFft).slice(0, 24) : []; 
    
    return (
      <div className="flex items-end justify-center gap-1 h-16 w-full bg-blue-50 rounded-xl p-4 border border-blue-100">
        {waves.length > 0 ? waves.map((v, i) => (
          <div
            key={i}
            className="w-1.5 bg-blue-500 rounded-full transition-all duration-75"
            style={{ 
              height: `${Math.max(10, v * 150)}%`,
              opacity: isMuted ? 0.3 : 1
            }}
          />
        )) : (
          <div className="text-blue-300 text-xs italic">Esperando señal de audio...</div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full min-h-screen flex flex-col bg-white">
            {/* Contenedor fijo para SimliAvatar */}
      <div className="fixed top-0 left-0 w-full h-[512px] bg-gray-900 z-10 flex items-center justify-center overflow-hidden border-b border-gray-700">
        <SimliAvatar
          ref={simliAvatarRef}
          apiKey={import.meta.env.VITE_SIMLI_API_KEY}
          avatarId={import.meta.env.VITE_SIMLI_AVATAR_ID}
          enabled={isAvatarEnabled}
          playAudio={useSimliAudioOutput}
          className="w-full h-full"
        />
        {/* PANEL DE CONTROL DE LLAVES (TEMPORAL) */}
        <div className="absolute top-4 left-4 bg-black/80 p-3 text-[10px] text-white font-mono rounded border border-white/20 z-50">
          <div className="font-bold border-b border-white/20 mb-1 pb-1">VITE ENV CHECK:</div>
          API KEY: {import.meta.env.VITE_SIMLI_API_KEY ? "✅ CARGADA" : "❌ VACÍA"}<br/>
          AVATAR ID: {import.meta.env.VITE_SIMLI_AVATAR_ID ? "✅ CARGADA" : "❌ VACÍA"}<br/>
          CONFIG ID: {import.meta.env.HUME_EVI_CONFIG_ID ? "✅ CARGADA" : "❌ VACÍA"}
        </div>
        <div className="absolute top-4 right-4 z-50">
          <button
            onClick={() => setIsAvatarEnabled((prev) => !prev)}
            className="bg-black/80 text-white text-[11px] px-3 py-1.5 rounded border border-white/20 hover:bg-black"
          >
            {isAvatarEnabled ? 'Apagar Avatar' : 'Encender Avatar'}
          </button>
        </div>
        <div className="absolute bottom-2 right-4 text-white text-[10px] opacity-50">
          Simli Avatar Active
        </div>
      </div>
      
      {/* Espaciador para compensar el div fijo */}
      <div className="h-[512px] w-full" />

      {/* Contenido del Chat */}
      <div className="flex-1 p-6 max-w-4xl mx-auto w-full space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-gray-800">Hume AI PoC</h2>
          <div className={`px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
            status.value === 'connected' ? 'bg-green-100 text-green-700' : 
            status.value === 'connecting' ? 'bg-yellow-100 text-yellow-700' : 
            'bg-red-100 text-red-700'
          }`}>
            {status.value}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={handleToggleConnection}
              disabled={status.value === 'connecting'}
              className={`flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold transition-all ${
                status.value === 'connected' 
                  ? 'bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-100' 
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-100'
              } ${status.value === 'connecting' ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {status.value === 'connected' ? <MicOff size={20} /> : <Mic size={20} />}
              {status.value === 'connected' ? 'Finalizar' : status.value === 'connecting' ? 'Conectando...' : 'Iniciar Conversación'}
            </button>

            {status.value === 'connected' && (
              <button
                onClick={() => isMuted ? unmute() : mute()}
                className={`p-3 rounded-xl border-2 transition-all ${
                  isMuted ? 'border-red-500 text-red-500 bg-red-50' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
              </button>
            )}
          </div>

          {renderWaves()}
          
          {isMuted && status.value === 'connected' && (
            <p className="text-center text-red-500 text-xs font-bold animate-pulse">
              EL MICRÓFONO ESTÁ SILENCIADO
            </p>
          )}
        </div>

        <div className="h-96 overflow-y-auto border border-gray-200 rounded-lg p-4 space-y-2 bg-gray-50">
          {messages.map((msg, idx) => {
            if (msg.type === 'user_message' || msg.type === 'assistant_message') {
              const content = msg.type === 'user_message' ? msg.message.content : msg.message.content;
              return (
                <div key={idx} className={`p-2 rounded-lg ${msg.type === 'user_message' ? 'bg-blue-50 ml-12' : 'bg-gray-200 mr-12'}`}>
                  <span className="font-bold text-xs uppercase block text-gray-500">
                    {msg.type === 'user_message' ? 'Tú' : 'Hume'}
                  </span>
                  <p className="text-gray-800">{content}</p>
                </div>
              );
            }
            return null;
          })}
        </div>

        {emotions && (
          <div className="mt-4 pb-10">
            <h3 className="text-sm font-semibold text-gray-600 mb-2">Emociones Detectadas:</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {emotions.map(([emotion, score]: [string, number]) => (
                <div key={emotion} className="flex items-center justify-between bg-gray-100 px-3 py-1 rounded-md">
                  <span className="text-xs text-gray-700 capitalize">{emotion}</span>
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-2 bg-gray-300 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-blue-500" 
                        style={{ width: `${(score as number) * 100}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono">{(score as number).toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const HumeChat = () => {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const onAudioReceivedRef = useRef<((msg: any) => void) | null>(null);

  useEffect(() => {
    const fetchToken = async () => {
      try {
        const response = await fetch('http://localhost:5000/api/hume-token');
        if (!response.ok) throw new Error('Failed to fetch token');
        const data = await response.json();
        if (data.accessToken) {
          setAccessToken(data.accessToken);
        }
      } catch (error) {
        console.error('Error fetching token:', error);
      }
    };

    fetchToken();
  }, []);

  if (!accessToken) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-gray-500">Obteniendo token de acceso...</p>
      </div>
    );
  }

  return (
    <VoiceProvider 
      onAudioReceived={(msg) => {
        if (onAudioReceivedRef.current) {
          onAudioReceivedRef.current(msg);
        }
      }}
    >
      <ChatContent accessToken={accessToken} onAudioReceivedRef={onAudioReceivedRef} />
    </VoiceProvider>
  );
};
