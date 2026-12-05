import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { devServerUrl, isLiveDiscoveryFile } from './dev-servers';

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

describe('isLiveDiscoveryFile', () => {
  test('trusts a discovery file while its writer runs: a file named for this process gives true', () => {
    expect(isLiveDiscoveryFile(`${process.pid}-${randomUUID()}.json`)).toBe(true);
  });

  test('skips a discovery file whose writer exited: a file named for a finished child gives false', () => {
    const { pid } = spawnSync(process.execPath, ['-e', '']);
    expect(isLiveDiscoveryFile(`${pid}-${randomUUID()}.json`)).toBe(false);
  });

  test('skips a discovery file without a writer pid: stale.json and 0-x.json give false', () => {
    expect(isLiveDiscoveryFile('stale.json')).toBe(false);
    expect(isLiveDiscoveryFile('0-x.json')).toBe(false);
  });

  test("skips a discovery file whose pid another user's process holds: kill failing with EPERM gives false", () => {
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
      throw Object.assign(new Error('kill EPERM'), { code: 'EPERM' });
    });
    onTestFinished(() => kill.mockRestore());
    expect(isLiveDiscoveryFile(`${process.pid}-${randomUUID()}.json`)).toBe(false);
  });
});
