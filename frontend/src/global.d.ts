declare module '@met4citizen/talkinghead' {
  export class TalkingHead {
    constructor(container: HTMLElement, options?: any);
    showAvatar(options: any): Promise<void>;
    // Agrega mas metodos si es necesario
  }
}

declare module '@met4citizen/headaudio' {
  export class HeadAudio {
    constructor(options?: any);
  }
}

declare module '*.glb' {
  const src: string;
  export default src;
}