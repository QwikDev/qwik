import { describe, expect, it, vi } from 'vitest';
import { StreamHandler } from './ssr-stream-handler';
import type { RenderToStreamOptions, StreamWriter } from './types';

const createDeferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

describe('StreamHandler', () => {
  it.each(['auto', 'direct'] as const)(
    'reports a failed background %s write at the final flush',
    async (strategy) => {
      const writeError = new Error('response closed');
      const stream: StreamWriter = { write: vi.fn(() => Promise.reject(writeError)) };
      const handler = new StreamHandler(
        {
          stream,
          streaming: { inOrder: { strategy, maximumInitialChunk: 1, maximumChunk: 1 } },
        } as RenderToStreamOptions,
        { firstFlush: 0, render: 0, snapshot: 0 }
      );

      handler.stream.write('first');
      await new Promise((resolve) => setTimeout(resolve, 0));
      handler.stream.write('second');

      await expect(handler.flush()).rejects.toBe(writeError);
      expect(stream.write).toHaveBeenCalledTimes(1);
    }
  );

  it('preserves an undefined background write rejection', async () => {
    const handler = new StreamHandler(
      {
        stream: { write: () => Promise.reject(undefined) },
        streaming: { inOrder: { strategy: 'auto', maximumInitialChunk: 1 } },
      } as RenderToStreamOptions,
      { firstFlush: 0, render: 0, snapshot: 0 }
    );

    handler.stream.write('first');
    await new Promise((resolve) => setTimeout(resolve, 0));

    await expect(handler.flush()).rejects.toBeUndefined();
  });

  it('does not leak a rejected flush when its result is ignored', async () => {
    const handler = new StreamHandler(
      {
        stream: { write: () => Promise.reject(undefined) },
        streaming: { inOrder: { strategy: 'auto', maximumInitialChunk: 1 } },
      } as RenderToStreamOptions,
      { firstFlush: 0, render: 0, snapshot: 0 }
    );
    const rejections: unknown[] = [];
    const onUnhandled = (reason: unknown) => rejections.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      handler.stream.write('first');
      await new Promise((resolve) => setTimeout(resolve, 0));
      void handler.flush();
      await new Promise((resolve) => setTimeout(resolve, 10));
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }

    expect(rejections).toEqual([]);
  });

  it('drops queued chunks when an in-flight write fails', async () => {
    const writeError = new Error('response closed');
    let rejectWrite!: (reason: unknown) => void;
    const firstWrite = new Promise<void>((_, reject) => (rejectWrite = reject));
    const stream: StreamWriter = { write: vi.fn(() => firstWrite) };
    const handler = new StreamHandler(
      {
        stream,
        streaming: { inOrder: { strategy: 'auto', maximumInitialChunk: 1, maximumChunk: 1 } },
      } as RenderToStreamOptions,
      { firstFlush: 0, render: 0, snapshot: 0 }
    );

    handler.stream.write('first');
    handler.stream.write('queued');
    const completion = expect(handler.flush()).rejects.toBe(writeError);
    rejectWrite(writeError);
    await completion;
    handler.stream.write('ignored');

    expect(stream.write).toHaveBeenCalledTimes(1);
  });

  it('should clear pendingFlush after a queued synchronous flush completes', async () => {
    const firstWrite = createDeferred();
    const chunks: string[] = [];
    let writeCount = 0;
    const stream: StreamWriter = {
      write(chunk) {
        chunks.push(chunk);
        writeCount++;
        if (writeCount === 1) {
          return firstWrite.promise;
        }
      },
    };
    const handler = new StreamHandler(
      {
        stream,
        streaming: {
          inOrder: {
            strategy: 'disabled',
          },
        },
      } as RenderToStreamOptions,
      {
        firstFlush: 0,
        render: 0,
        snapshot: 0,
      }
    );

    handler.stream.write('a');
    const firstFlush = handler.flush();
    expect(firstFlush).toBeInstanceOf(Promise);
    expect(handler.waitForPendingFlush()).toBe(firstFlush);

    handler.stream.write('b');
    const queuedFlush = handler.flush();
    expect(queuedFlush).toBeInstanceOf(Promise);

    firstWrite.resolve();
    await queuedFlush;

    expect(chunks).toEqual(['a', 'b']);
    expect(handler.waitForPendingFlush()).toBeUndefined();

    handler.stream.write('c');
    const thirdFlush = handler.flush();

    expect(thirdFlush).toBeUndefined();
    expect(chunks).toEqual(['a', 'b', 'c']);
    expect(handler.waitForPendingFlush()).toBeUndefined();
  });

  describe('first flush hold', () => {
    const createHeldHandler = () => {
      const chunks: string[] = [];
      const handler = new StreamHandler(
        {
          stream: { write: (chunk: string) => void chunks.push(chunk) },
          streaming: { inOrder: { strategy: 'auto', maximumInitialChunk: 10, maximumChunk: 10 } },
        } as RenderToStreamOptions,
        {
          firstFlush: 0,
          render: 0,
          snapshot: 0,
        }
      );
      handler.isFirstFlushHeld = true;
      return { handler, chunks };
    };

    it('a held flush writes nothing', () => {
      const { handler, chunks } = createHeldHandler();

      handler.stream.write('a');
      handler.flush();

      expect(chunks).toEqual([]);
      expect(handler.networkFlushes).toBe(0);
    });

    it('a held flush does not report the first write', () => {
      const { handler } = createHeldHandler();
      const onFirstWrite = vi.fn();
      handler.onFirstWrite = onFirstWrite;

      handler.stream.write('a');
      handler.flush();
      expect(onFirstWrite).not.toHaveBeenCalled();

      handler.isFirstFlushHeld = false;
      handler.flush();
      expect(onFirstWrite).toHaveBeenCalledTimes(1);
    });

    it('the first flush after release writes the whole buffer', () => {
      const { handler, chunks } = createHeldHandler();

      handler.stream.write('a');
      handler.flush();
      handler.stream.write('b');
      handler.isFirstFlushHeld = false;
      expect(chunks).toEqual([]);

      handler.flush();

      expect(chunks).toEqual(['ab']);
      expect(handler.networkFlushes).toBe(1);
    });

    it('a stream block that ends while held stays in the buffer', () => {
      const { handler, chunks } = createHeldHandler();

      handler.streamBlockStart();
      handler.stream.write('block');
      handler.streamBlockEnd();
      expect(chunks).toEqual([]);

      handler.isFirstFlushHeld = false;
      handler.flush();

      expect(chunks).toEqual(['block']);
    });

    it('a buffer past maximumInitialChunk stays held', () => {
      const { handler, chunks } = createHeldHandler();

      handler.stream.write('a'.repeat(20));

      expect(chunks).toEqual([]);
    });

    it('the first write after release flushes a buffer past maximumInitialChunk', () => {
      const { handler, chunks } = createHeldHandler();

      handler.stream.write('a'.repeat(20));
      handler.isFirstFlushHeld = false;
      handler.stream.write('b');

      expect(chunks).toEqual(['a'.repeat(20) + 'b']);
    });
  });

  describe('head slot', () => {
    const createHandler = (strategy: 'auto' | 'direct' | 'disabled' = 'auto') => {
      const chunks: string[] = [];
      const handler = new StreamHandler(
        {
          stream: { write: (chunk: string) => void chunks.push(chunk) },
          streaming: { inOrder: { strategy, maximumInitialChunk: 100, maximumChunk: 100 } },
        } as RenderToStreamOptions,
        { firstFlush: 0, render: 0, snapshot: 0 }
      );
      handler.isFirstFlushHeld = true;
      const sendFirstChunk = () => {
        handler.isFirstFlushHeld = false;
        handler.flush();
      };
      return { handler, chunks, sendFirstChunk };
    };

    it('puts the slot\'s HTML where it was marked when the first chunk goes out: marked after "<head>a" and given "<link b>", the chunk is "<head>a<link b></head>"', () => {
      const { handler, chunks, sendFirstChunk } = createHandler();
      handler.stream.write('<head>a');
      handler.markHeadSlot();
      handler.stream.write('</head>');

      expect(handler.addToHeadSlot('<link b>')).toBe(true);
      sendFirstChunk();

      expect(chunks).toEqual(['<head>a<link b></head>']);
    });

    it('keeps the order HTML was added in: "<link a>" then "<link b>" gives "<link a><link b>"', () => {
      const { handler, chunks, sendFirstChunk } = createHandler();
      handler.markHeadSlot();
      handler.stream.write('</head>');

      handler.addToHeadSlot('<link a>');
      handler.addToHeadSlot('<link b>');
      sendFirstChunk();

      expect(chunks).toEqual(['<link a><link b></head>']);
    });

    it('leaves an empty slot out: a marked slot given nothing sends the buffer as written', () => {
      const { handler, chunks, sendFirstChunk } = createHandler();
      handler.stream.write('<head>');
      handler.markHeadSlot();
      handler.stream.write('</head>');

      sendFirstChunk();

      expect(chunks).toEqual(['<head></head>']);
    });

    it('takes HTML only until the first chunk goes out: after it, addToHeadSlot("<link late>") returns false and the next chunk is sent as written', () => {
      const { handler, chunks, sendFirstChunk } = createHandler();
      handler.stream.write('<head>');
      handler.markHeadSlot();
      handler.addToHeadSlot('<link early>');
      sendFirstChunk();

      expect(handler.addToHeadSlot('<link late>')).toBe(false);
      handler.stream.write('<p>');
      handler.flush();

      expect(chunks).toEqual(['<head><link early>', '<p>']);
    });

    it("keeps the slot's place when a stream block ends while the first flush is held: the block's content follows the slot's HTML", () => {
      const { handler, chunks, sendFirstChunk } = createHandler();
      handler.stream.write('<head>');
      handler.markHeadSlot();
      handler.streamBlockStart();
      handler.stream.write('block');
      handler.streamBlockEnd();

      handler.addToHeadSlot('<link>');
      sendFirstChunk();

      expect(chunks).toEqual(['<head><link>block']);
    });

    it('fills the slot when streaming is disabled, as renderToString does: the one chunk sent at the end is "<head><link></head><body>"', () => {
      const { handler, chunks, sendFirstChunk } = createHandler('disabled');
      handler.stream.write('<head>');
      handler.markHeadSlot();
      handler.stream.write('</head><body>');

      handler.addToHeadSlot('<link>');
      sendFirstChunk();

      expect(chunks).toEqual(['<head><link></head><body>']);
    });

    it('has no slot when it is marked inside a stream block: addToHeadSlot("<link>") returns false', () => {
      const { handler, chunks, sendFirstChunk } = createHandler();
      handler.streamBlockStart();
      handler.stream.write('<head>');
      handler.markHeadSlot();
      handler.streamBlockEnd();

      expect(handler.addToHeadSlot('<link>')).toBe(false);
      sendFirstChunk();

      expect(chunks).toEqual(['<head>']);
    });

    it('has no slot with direct streaming: addToHeadSlot("<link>") returns false and "<head>" goes straight out', () => {
      const { handler, chunks } = createHandler('direct');
      handler.stream.write('<head>');
      handler.markHeadSlot();

      expect(handler.addToHeadSlot('<link>')).toBe(false);
      expect(chunks).toEqual(['<head>']);
    });

    it('has no slot when the first flush isn\'t held, as in a container that isn\'t a document: addToHeadSlot("<link>") returns false', () => {
      const { handler } = createHandler();
      handler.isFirstFlushHeld = false;
      handler.stream.write('<div>');
      handler.markHeadSlot();

      expect(handler.addToHeadSlot('<link>')).toBe(false);
    });
  });
});
