declare module '@met4citizen/talkinghead' {
  export class TalkingHead {
    constructor(container: HTMLElement, options?: any);
    showAvatar(options: any): Promise<void>;
    setPose(pose: any, time?: number): void;
    setExpression(expression: any, time?: number): void;
    // Agrega mas metodos si es necesario
  }
}

declare module '@met4citizen/headaudio/modules/headaudio.mjs' {
  export class HeadAudio extends AudioWorkletNode {
    constructor(audioCtx: AudioContext, options?: any);
    loadModel(url: string, reset?: boolean): Promise<void>;
    update(dt: number): void;
    start(): void;
    stop(): void;
    isRunning: boolean;
    onviseme: ((data: any) => void) | null;
    onvalue: ((name: string, value: number) => void) | null;
  }
}

declare module '*.glb' {
  const src: string;
  export default src;
}

interface ImportMetaEnv {
  readonly HUME_EVI_CONFIG_ID: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}