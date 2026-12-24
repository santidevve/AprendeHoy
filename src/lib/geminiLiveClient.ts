/**
 * Browser-safe Gemini Live WebSocket client (no external dependencies).
 * - Captures the microphone, downsamples to 16 kHz PCM16, and streams it.
 * - Plays 24 kHz PCM16 audio chunks returned by the model with barge-in support.
 * - Surfaces live input/output transcriptions.
 */

export type LiveSessionStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'reconnecting'
  | 'ended'
  | 'error';

export interface GeminiLiveCallbacks {
  onStatus?: (status: LiveSessionStatus) => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onOpenYouGlish?: (expression: string) => void;
  onError?: (message: string) => void;
  onClose?: (reason?: string) => void;
}

export interface GeminiLiveSessionOptions {
  token: string;
  model: string;
  callbacks?: GeminiLiveCallbacks;
}

const LIVE_WS_BASE =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(input[0].slice(0));
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

function floatToPcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
}

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === INPUT_SAMPLE_RATE) return input;
  const ratio = inputRate / INPUT_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j];
      count += 1;
    }
    output[i] = count > 0 ? sum / count : input[Math.min(start, input.length - 1)] ?? 0;
  }
  return output;
}

export class GeminiLiveSession {
  private readonly token: string;
  private readonly model: string;
  private readonly callbacks: GeminiLiveCallbacks;
  private ws: WebSocket | null = null;
  private inputContext: AudioContext | null = null;
  private outputContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private workletUrl: string | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private nextPlayAt = 0;
  private muted = false;
  private closed = false;
  private setupComplete = false;

  constructor(options: GeminiLiveSessionOptions) {
    this.token = options.token;
    this.model = options.model;
    this.callbacks = options.callbacks ?? {};
  }

  private setStatus(status: LiveSessionStatus) {
    this.callbacks.onStatus?.(status);
  }

  async connect(): Promise<void> {
    this.closed = false;
    this.setupComplete = false;
    this.setStatus('connecting');

    // Prepare capture + playback contexts while we still have the user gesture.
    await this.prepareAudio();

    const url = `${LIVE_WS_BASE}?access_token=${encodeURIComponent(this.token)}`;
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          setup: { model: `models/${this.model}` },
        })
      );
    };

    ws.onmessage = (event) => {
      void this.handleServerMessage(event.data);
    };

    ws.onerror = () => {
      if (this.closed) return;
      this.callbacks.onError?.(
        'Se perdió la conexión con el Teacher Virtual. Revisa tu micrófono e inténtalo de nuevo.'
      );
    };

    ws.onclose = (event) => {
      if (this.closed) return;
      this.setupComplete = false;
      this.stopAudioNodes();
      const reason = event.reason || `code ${event.code}`;
      this.setStatus('ended');
      this.callbacks.onClose?.(reason);
    };
  }

  private async prepareAudio(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador no permite capturar el micrófono.');
    }

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.inputContext = new AudioCtx();
    if (this.inputContext.state === 'suspended') {
      await this.inputContext.resume().catch(() => {});
    }

    try {
      this.outputContext = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
    } catch {
      this.outputContext = new AudioCtx();
    }

    const source = this.inputContext.createMediaStreamSource(this.mediaStream);
    const targetSampleRate = this.inputContext.sampleRate;

    const handleSamples = (samples: Float32Array) => {
      if (!this.setupComplete || this.muted || this.closed) return;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const downsampled = downsampleTo16k(samples, targetSampleRate);
      if (downsampled.length === 0) return;
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              data: floatToPcm16Base64(downsampled),
              mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}`,
            },
          },
        })
      );
    };

    if (this.inputContext.audioWorklet) {
      try {
        const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
        this.workletUrl = URL.createObjectURL(blob);
        await this.inputContext.audioWorklet.addModule(this.workletUrl);
        const node = new AudioWorkletNode(this.inputContext, 'pcm-capture-processor');
        node.port.onmessage = (event: MessageEvent<Float32Array>) => {
          handleSamples(event.data);
        };
        source.connect(node);
        this.workletNode = node;
        return;
      } catch {
        // Fall back to ScriptProcessorNode below
      }
    }

    const processor = this.inputContext.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (event) => {
      handleSamples(new Float32Array(event.inputBuffer.getChannelData(0)));
    };
    source.connect(processor);
    // ScriptProcessor needs a sink to run; a muted gain keeps it silent.
    const silentGain = this.inputContext.createGain();
    silentGain.gain.value = 0;
    processor.connect(silentGain);
    silentGain.connect(this.inputContext.destination);
    this.processorNode = processor;
  }

  private async handleServerMessage(raw: unknown): Promise<void> {
    let text: string;
    if (typeof raw === 'string') {
      text = raw;
    } else if (raw instanceof Blob) {
      text = await raw.text();
    } else if (raw instanceof ArrayBuffer) {
      text = new TextDecoder().decode(raw);
    } else {
      return;
    }

    let data: {
      setupComplete?: unknown;
      toolCall?: {
        functionCalls?: Array<{
          id?: string;
          name?: string;
          args?: Record<string, unknown>;
        }>;
      };
      serverContent?: {
        modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string }; text?: string }[] };
        inputTranscription?: { text?: string };
        outputTranscription?: { text?: string };
        interrupted?: boolean;
        turnComplete?: boolean;
      };
      goAway?: unknown;
    };
    try {
      data = JSON.parse(text);
    } catch {
      return;
    }

    if (data.setupComplete) {
      this.setupComplete = true;
      this.setStatus('listening');
      return;
    }

    const functionCalls = data.toolCall?.functionCalls;
    if (functionCalls?.length) {
      const functionResponses: Array<{
        id?: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];
      for (const call of functionCalls) {
        if (call.name === 'open_youglish') {
          const expr =
            typeof call.args?.expression === 'string'
              ? call.args.expression.trim()
              : '';
          if (expr) {
            this.callbacks.onOpenYouGlish?.(expr);
          }
          functionResponses.push({
            ...(call.id ? { id: call.id } : {}),
            name: 'open_youglish',
            response: expr
              ? { ok: true, expression: expr, shownInChat: true }
              : { ok: false, error: 'Missing expression' },
          });
        }
      }
      if (
        functionResponses.length > 0 &&
        this.ws &&
        this.ws.readyState === WebSocket.OPEN
      ) {
        this.ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
      }
    }

    const content = data.serverContent;
    if (!content) return;

    if (content.interrupted) {
      this.clearPlaybackQueue();
      this.setStatus('listening');
    }

    const parts = content.modelTurn?.parts;
    if (parts?.length) {
      for (const part of parts) {
        if (part.inlineData?.data) {
          this.enqueueAudio(part.inlineData.data);
        }
      }
    }

    if (content.inputTranscription?.text) {
      this.callbacks.onInputTranscript?.(content.inputTranscription.text);
    }
    if (content.outputTranscription?.text) {
      this.callbacks.onOutputTranscript?.(content.outputTranscription.text);
    }
    if (content.turnComplete) {
      this.callbacks.onTurnComplete?.();
    }
  }

  private enqueueAudio(base64Pcm: string): void {
    const ctx = this.outputContext;
    if (!ctx) return;
    const pcm = base64ToInt16(base64Pcm);
    if (pcm.length === 0) return;

    const float = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i += 1) {
      float[i] = pcm[i] / 0x8000;
    }

    const buffer = ctx.createBuffer(1, float.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(float, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, this.nextPlayAt);
    this.nextPlayAt = startAt + buffer.duration;

    this.setStatus('speaking');
    source.onended = () => {
      this.sources = this.sources.filter((item) => item !== source);
      if (this.sources.length === 0 && this.nextPlayAt <= ctx.currentTime + 0.05) {
        if (this.setupComplete && !this.closed) this.setStatus('listening');
      }
    };
    this.sources.push(source);
    source.start(startAt);
  }

  clearPlaybackQueue(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    this.sources = [];
    this.nextPlayAt = 0;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.mediaStream) {
      for (const track of this.mediaStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  sendText(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed || !this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) {
      return false;
    }
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: trimmed }] }],
          turnComplete: true,
        },
      })
    );
    return true;
  }

  close(): void {
    this.closed = true;
    this.setupComplete = false;
    this.clearPlaybackQueue();
    this.stopAudioNodes();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('ended');
  }

  private stopAudioNodes(): void {
    if (this.workletNode) {
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode.port.onmessage = null;
      this.workletNode = null;
    }
    if (this.processorNode) {
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) track.stop();
      this.mediaStream = null;
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
    if (this.inputContext) {
      void this.inputContext.close().catch(() => {});
      this.inputContext = null;
    }
    if (this.outputContext) {
      void this.outputContext.close().catch(() => {});
      this.outputContext = null;
    }
  }
}
