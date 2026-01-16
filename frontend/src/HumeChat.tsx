import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useVoice, VoiceProvider } from '@humeai/voice-react';
import { Mic, MicOff } from 'lucide-react';
import { TalkingHead } from '@met4citizen/talkinghead';
import { HeadAudio } from '@met4citizen/headaudio/modules/headaudio.mjs';
import juliaAvatarUrl from './assets/julia.glb';

const ChatContent = ({ accessToken }: { accessToken: string }) => {
  const { 
    connect, 
    disconnect, 
    status, 
    messages, 
    lastVoiceMessage, 
    micFft,
    isMuted,
    unmute,
    mute
  } = useVoice();

  const containerRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const headRef = useRef<any>(null); 
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const headAudioRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  // Inicializar TalkingHead
  useEffect(() => {
    if (containerRef.current && !headRef.current) {
      const head = new TalkingHead(containerRef.current, {
        showSubtitles: false,
        avatarIdle: true,
        avatarMood: 'neutral'
      });
      headRef.current = head;

      head.showAvatar({
        url: juliaAvatarUrl,
        body: 'F',
        avatarMood: 'neutral'
      }).then(() => {
        console.log("Avatar cargado correctamente");
      }).catch((err: Error) => {
        console.error("Error al cargar el avatar:", err);
      });
    }
  }, []);

  // Inicializar HeadAudio
  useEffect(() => {
    const initHeadAudio = async () => {
      try {
        if (!audioContextRef.current) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        
        const ctx = audioContextRef.current;
        await ctx.audioWorklet.addModule('/headaudio/headworklet.mjs');
        
        const node = new HeadAudio(ctx, {
          processorOptions: {
            visemeEventsEnabled: true
          }
        });
        
        await node.loadModel('/headaudio/model-en-mixed.bin');
        
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        node.onviseme = (data: any) => {
          // Callback de visemas detectados
          if (data.viseme) {
            // console.log("Visema:", data.viseme);
          }
        };

        node.onvalue = (name: string, value: number) => {
          // Sincronizar con TalkingHead
          if (headRef.current) {
            // Nota: TalkingHead aplica las expresiones/visemas
            headRef.current.setExpression({ [name]: value });
          }
        };

        headAudioRef.current = node;
        node.start();
        console.log("HeadAudio inicializado y listo");
      } catch (err) {
        console.error("Error inicializando HeadAudio:", err);
      }
    };

    initHeadAudio();
  }, []);

  // Loop de animacion para HeadAudio
  useEffect(() => {
    let lastTime = performance.now();
    let frameId: number;

    const loop = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;

      if (headAudioRef.current && headAudioRef.current.isRunning) {
        headAudioRef.current.update(dt);
      }

      frameId = requestAnimationFrame(loop);
    };

    frameId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, []);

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
          configId: "ddf9006c-a862-411b-86c2-d68293910be2", 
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
      {/* Contenedor fijo para TalkingHead */}
      <div 
        ref={containerRef}
        className="fixed top-0 left-0 w-full h-80 bg-gray-900 z-10 flex items-center justify-center overflow-hidden border-b border-gray-700"
      >
        <div className="absolute bottom-2 right-4 text-white text-[10px] opacity-50">
          TalkingHead Active
        </div>
      </div>

      {/* Espaciador para compensar el div fijo */}
      <div className="h-80 w-full" />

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
    <VoiceProvider>
      <ChatContent accessToken={accessToken} />
    </VoiceProvider>
  );
};
