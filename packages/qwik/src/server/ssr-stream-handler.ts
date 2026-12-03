import { isPromise } from './qwik-copy';
import type { IStreamHandler, SSRInternalStreamWriter } from './qwik-types';
import { createStringStreamWriter } from './ssr-stream-writer';
import type {
  InOrderStreaming,
  RenderToStreamOptions,
  RenderToStreamResult,
  StreamWriter,
} from './types';
import { createTimer } from './utils';

export class StreamHandler implements IStreamHandler {
  private bufferSize = 0;
  private buffer: string = '';
  private firstWriteNotified = false;
  public onFirstWrite: (() => void) | undefined;
  public networkFlushes = 0;
  public isFirstFlushHeld = false;
  private inOrderStreaming: InOrderStreaming;
  private streamBlockDepth = 0;
  private streamBlockBuffer: string = '';
  private streamBlockBufferSize = 0;
  private headSlotOffset: number | undefined;
  private headSlotHtml = '';
  private nativeStream: StreamWriter;
  private firstFlushTimer = createTimer();
  private pendingFlush: Promise<void> | undefined;
  private flushQueued = false;
  private hasFlushError = false;
  private flushError: unknown;
  public stream: SSRInternalStreamWriter;

  constructor(
    public opts: RenderToStreamOptions,
    public timing: RenderToStreamResult['timing']
  ) {
    this.inOrderStreaming = opts.streaming?.inOrder ?? {
      strategy: 'auto',
      maximumInitialChunk: 20_000,
      maximumChunk: 10_000,
    };
    this.nativeStream = opts.stream;
    this.stream = this.setupStreamWriter();
  }

  private setupStreamWriter(): SSRInternalStreamWriter {
    const handler = this;
    let stream: SSRInternalStreamWriter;
    switch (this.inOrderStreaming.strategy) {
      case 'disabled':
        stream = createStringStreamWriter((chunk: string) => {
          if (chunk === undefined || chunk === null || handler.hasFlushError) {
            return;
          }
          handler.enqueue(chunk);
        });
        break;
      case 'direct': {
        const originalStream = this.nativeStream;
        stream = createStringStreamWriter((chunk: string) => {
          if (chunk === undefined || chunk === null || handler.hasFlushError) {
            return;
          }
          handler.notifyFirstWrite();
          if (handler.pendingFlush) {
            const queued = handler.pendingFlush.then(() => originalStream.write(chunk));
            return handler.trackPendingFlush(queued);
          }
          return handler.trackPendingFlush(originalStream.write(chunk));
        });
        break;
      }
      default:
      case 'auto': {
        const minimumChunkSize = this.inOrderStreaming.maximumChunk ?? 0;
        const initialChunkSize = this.inOrderStreaming.maximumInitialChunk ?? 0;
        stream = createStringStreamWriter((chunk) => {
          if (chunk === undefined || chunk === null || handler.hasFlushError) {
            return;
          }

          handler.enqueue(chunk);

          // Check if we should flush (only if not inside a stream block)
          if (handler.streamBlockDepth === 0) {
            const maxBufferSize =
              handler.networkFlushes === 0 ? initialChunkSize : minimumChunkSize;
            if (handler.bufferSize >= maxBufferSize) {
              return handler.flush();
            }
          }
        });
        break;
      }
    }
    return stream;
  }

  private enqueue(chunk: string) {
    const len = chunk.length;
    if (this.streamBlockDepth > 0) {
      // Inside a stream block, accumulate in stream block buffer
      this.streamBlockBuffer += chunk;
      this.streamBlockBufferSize += len;
    } else {
      // Normal buffering
      this.bufferSize += len;
      this.buffer += chunk;
    }
  }

  private trackPendingFlush(result: ReturnType<StreamWriter['write']>) {
    if (!isPromise(result)) {
      return;
    }

    const pending = Promise.resolve(result)
      .catch((error) => {
        this.recordFlushError(error);
        throw error;
      })
      .finally(() => {
        if (this.pendingFlush === pending) {
          this.pendingFlush = undefined;
        }
      });
    void pending.catch(() => {});
    this.pendingFlush = pending;
    return pending;
  }

  private recordFlushError(error: unknown) {
    if (!this.hasFlushError) {
      this.hasFlushError = true;
      this.flushError = error;
      this.buffer = '';
      this.bufferSize = 0;
      this.streamBlockBuffer = '';
      this.streamBlockBufferSize = 0;
    }
  }

  private notifyFirstWrite() {
    if (!this.firstWriteNotified) {
      this.firstWriteNotified = true;
      this.onFirstWrite?.();
    }
  }

  markHeadSlot() {
    if (
      this.isFirstFlushHeld &&
      this.streamBlockDepth === 0 &&
      this.inOrderStreaming.strategy !== 'direct'
    ) {
      this.headSlotOffset = this.buffer.length;
    }
  }

  addToHeadSlot(html: string): boolean {
    if (this.headSlotOffset === undefined) {
      return false;
    }
    this.headSlotHtml += html;
    return true;
  }

  private flushBuffer() {
    this.notifyFirstWrite();
    let chunk = this.buffer;
    if (this.headSlotOffset !== undefined) {
      chunk =
        chunk.slice(0, this.headSlotOffset) + this.headSlotHtml + chunk.slice(this.headSlotOffset);
      this.headSlotOffset = undefined;
      this.headSlotHtml = '';
    }
    this.buffer = '';
    this.bufferSize = 0;
    this.networkFlushes++;
    if (this.networkFlushes === 1) {
      this.timing.firstFlush = this.firstFlushTimer();
    }

    return this.trackPendingFlush(this.nativeStream.write(chunk));
  }

  flush(): Promise<void> | void {
    if (this.hasFlushError) {
      const failedFlush = Promise.reject<void>(this.flushError);
      void failedFlush.catch(() => {});
      return failedFlush;
    }
    if (!this.buffer || this.isFirstFlushHeld) {
      return this.waitForPendingFlush();
    }

    if (this.pendingFlush) {
      if (!this.flushQueued) {
        this.flushQueued = true;
        const queued = this.pendingFlush.then(() => {
          this.flushQueued = false;
          this.pendingFlush = undefined;
          return this.flush();
        });
        this.trackPendingFlush(queued);
      }
      return this.pendingFlush;
    }

    return this.flushBuffer();
  }

  waitForPendingFlush() {
    return this.pendingFlush;
  }

  streamBlockStart() {
    this.streamBlockDepth++;
  }

  streamBlockEnd() {
    this.streamBlockDepth--;
    if (this.streamBlockDepth === 0 && this.streamBlockBuffer) {
      // Move block buffer to main buffer and flush as one chunk
      this.buffer += this.streamBlockBuffer;
      this.bufferSize += this.streamBlockBufferSize;
      this.streamBlockBuffer = '';
      this.streamBlockBufferSize = 0;
      return this.flush();
    }
  }
}
