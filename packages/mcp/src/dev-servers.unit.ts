import { describe, expect, test } from 'vitest';
import { devServerUrl } from './dev-servers';

describe('devServerUrl', () => {
  test('reports the local url first: a server on every interface gives its localhost url', () => {
    expect(
      devServerUrl({
        local: ['http://localhost:5173/'],
        network: ['http://192.168.1.20:5173/'],
        networkInterfaceNames: ['en0'],
      })
    ).toBe('http://localhost:5173/');
  });

  test('reports the network url when Vite lists no local one: a server bound to 192.168.1.20 gives that url', () => {
    expect(
      devServerUrl({
        local: [],
        network: ['http://192.168.1.20:5173/'],
        networkInterfaceNames: ['en0'],
      })
    ).toBe('http://192.168.1.20:5173/');
  });

  test('reports nothing before Vite listens: no resolved urls give undefined', () => {
    expect(devServerUrl(undefined)).toBeUndefined();
  });
});
